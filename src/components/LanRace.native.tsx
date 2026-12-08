import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Network from 'expo-network';
import TcpSocket from 'react-native-tcp-socket';
import type Socket from 'react-native-tcp-socket/lib/types/Socket';
import type Server from 'react-native-tcp-socket/lib/types/Server';
import { MazeBoard } from './MazeBoard';
import { GameIcon } from './GameIcon';
import { VirtualTiltControls } from './VirtualTiltControls';
import { useGame } from '../context/GameContext';
import { useTiltSensor } from '../sensors/useTiltSensor';
import { createRaceLevel, isProceduralSize } from '../game/raceLevel';
import { PROCEDURAL_PRESETS, ProceduralSize } from '../game/mazeGenerator';

import { createInitialBallState, stepBallPhysics } from '../game/engine';
import { BallState, LevelDefinition, Vector2D } from '../types/game';

const PORT = 43871;
type Frame = { balls: BallState[]; winner: number | null; countdown: number; wants?: boolean[] };
export default function LanRace() {
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const landscape = winW > winH;
  const { settings } = useGame();
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState('Conectem os dois celulares ao mesmo Wi-Fi.');
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState<LevelDefinition | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [player, setPlayer] = useState(0);
  const [roomSize, setRoomSize] = useState<ProceduralSize>('medium');
  const [roomSeed, setRoomSeed] = useState(() => Math.floor(Math.random()*1000000));
  const [width, setWidth] = useState(300);
  const [roomIp, setRoomIp] = useState<string | null>(null);
  const [paused, setPausedState] = useState(false);
  const pausedRef = useRef(false);
  const setPaused = (value: boolean) => { pausedRef.current = value; setPausedState(value); };
  const requestRematch = useRef<() => void>(() => {});
  const [inSettings, setInSettings] = useState(false);
  // Ao voltar das Configurações, o menu de pausa reaparece
  useFocusEffect(useCallback(() => { setInSettings(false); }, []));
  const socket = useRef<Socket | null>(null);
  const server = useRef<Server | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const remoteTilt = useRef<Vector2D>({x:0,y:0});
  const lastInput = useRef(0);
  const closed = useRef(false);
  const { tiltRef, setManualTilt, isSensorAvailable, captureNeutral } = useTiltSensor({enabled:!!level,settings});
  const raceCountdown = frame?.countdown ?? 0;
  // Durante a contagem, a posição atual do aparelho vira o ponto neutro da corrida
  useEffect(() => { if (raceCountdown > 0) captureNeutral(); }, [raceCountdown, captureNeutral]);
  const leaveRoomRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => leaveRoomRef.current());
    return () => sub.remove();
  }, []);
  const stop = () => {
    closed.current = true;
    pausedRef.current = false;
    requestRematch.current = () => {};
    if (interval.current) clearInterval(interval.current);
    interval.current = null;
    socket.current?.destroy(); socket.current = null;
    server.current?.close(); server.current = null;
  };
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      // Sala criada e ainda sem convidado: mantém aberta para dar tempo de enviar o IP (ex.: WhatsApp).
      if(state !== 'active' && server.current && !socket.current) return;
      if(state !== 'active') { stop(); setLevel(null); setFrame(null); setBusy(false); setMessage('Partida encerrada: mantenha o jogo aberto nos dois celulares.'); }
    });
    return () => {sub.remove(); stop();};
  }, []);
  const fail = (text: string) => {stop(); setPausedState(false); setRoomIp(null); setBusy(false); setLevel(null); setFrame(null); setMessage(text);};
  const send = (s: Socket, data: unknown) => s.write(JSON.stringify(data)+'\n');
  const listen = (s: Socket, receive: (data: Record<string, unknown>) => void) => {
    let buffer = '';
    s.setNoDelay(true);
    s.on('data', chunk => {
      buffer += chunk.toString();
      if(buffer.length > 65536) {fail('Mensagem inválida. Crie uma nova sala.'); return;}
      let end: number;
      while((end=buffer.indexOf('\n')) >= 0) {
        const line=buffer.slice(0,end); buffer=buffer.slice(end+1);
        try {const data=JSON.parse(line); if(data && typeof data==='object') receive(data);}
        catch {fail('A conexão recebeu uma mensagem inválida.'); return;}
      }
    });
    s.on('error', () => {if(!closed.current && socket.current===s) fail('Falha na conexão. Confira o Wi-Fi e o endereço da sala.');});
    s.on('close', () => {if(!closed.current && socket.current===s) fail('O outro jogador saiu. Crie ou entre em outra sala.');});
    s.setTimeout(15000);
    s.on('timeout', () => {if(!closed.current && socket.current===s) fail('Conexão perdida. Confira o Wi-Fi e tente novamente.');});
  };
  const host = async () => {
    stop(); closed.current=false; setBusy(true); setPlayer(0); setMessage('Criando sala…');
    try {
      const network=await Network.getNetworkStateAsync();
      if(network.type !== Network.NetworkStateType.WIFI) throw new Error('Wi-Fi');
      const ip=await Network.getIpAddressAsync();
      if(closed.current) return;
      if(ip==='0.0.0.0') throw new Error('IP');
      setRoomIp(ip);
      const seed=roomSeed;
      const size=roomSize;
      const map=createRaceLevel(seed,size);
      const reverse={...map,grid:map.grid.map(row=>row.map(cell=>cell===2?3:cell===3?2:cell))} as LevelDefinition;
      server.current=TcpSocket.createServer(s=>{
        if(socket.current) {s.destroy(); return;}
        socket.current=s;
        const wants=[false,false];
        listen(s,data=>{
          if(data.type==='input' && typeof data.x==='number' && typeof data.y==='number' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
            remoteTilt.current={x:Math.max(-1.8,Math.min(1.8,data.x)),y:Math.max(-1.8,Math.min(1.8,data.y))}; lastInput.current=Date.now();
          }
          if(data.type==='rematch') wants[1]=true;
        });
        send(s,{type:'map',seed,size});
        setLevel(map); setMessage('Você começa no lado azul. Alcance o círculo verde.');
        let balls=[createInitialBallState(map),createInitialBallState(reverse)];
        let winner: number|null=null;
        let start=Date.now()+3000;
        requestRematch.current=()=>{wants[0]=true;};
        interval.current=setInterval(()=>{
          if(winner!==null && wants[0] && wants[1]) {
            balls=[createInitialBallState(map),createInitialBallState(reverse)];
            winner=null; start=Date.now()+3000; wants[0]=false; wants[1]=false; remoteTilt.current={x:0,y:0};
          }
          const countdown=Math.max(0,Math.ceil((start-Date.now())/1000));
          if(!countdown && winner===null) {
            const inputs=[pausedRef.current?{x:0,y:0}:tiltRef.current,Date.now()-lastInput.current<500?remoteTilt.current:{x:0,y:0}];
            const results=balls.map((ball,i)=>stepBallPhysics(ball,i===0?map:reverse,inputs[i],0.04,1));
            balls=results.map(r=>r.ball);
            if(results[0].reachedGoal && results[1].reachedGoal) winner=2;
            else if(results[0].reachedGoal) winner=0;
            else if(results[1].reachedGoal) winner=1;
          }
          const next={balls,winner,countdown,wants:[wants[0],wants[1]]};
          setFrame(next); send(s,{type:'frame',...next});
        },40);
      });
      server.current.on('error',()=>fail('Não foi possível abrir a sala. Tente novamente.'));
      server.current.listen({port:PORT,host:ip},()=>setMessage('Sala criada: '+ip+' — informe este endereço ao outro jogador.'));
    } catch {fail('Conecte o celular ao Wi-Fi para criar a sala.');}
  };
  const join = () => {
    if(!TcpSocket.isIPv4(address.trim())) {setMessage('Digite o endereço IP mostrado no celular que criou a sala.');return;}
    stop(); closed.current=false; setBusy(true);setPlayer(1);setMessage('Conectando…');
    try {
      const s=TcpSocket.createConnection({host:address.trim(),port:PORT,connectTimeout:10000},()=>{
        interval.current=setInterval(()=>send(s,{type:'input',...(pausedRef.current?{x:0,y:0}:tiltRef.current)}),40);
        requestRematch.current=()=>send(s,{type:'rematch'});
      });
      socket.current=s;
      listen(s,data=>{
        if(data.type==='map' && typeof data.seed==='number' && Number.isFinite(data.seed)) {
          setLevel(createRaceLevel(data.seed, isProceduralSize(data.size) ? data.size : 'medium'));
          setMessage('Você começa no lado verde. Alcance o círculo azul.');
        }
        if(data.type==='frame' && Array.isArray(data.balls) && data.balls.length===2
          && data.balls.every(b=>b && ['x','y','vx','vy','radius'].every(k=>typeof b[k]==='number' && Number.isFinite(b[k])))
          && (data.winner===null || data.winner===0 || data.winner===1 || data.winner===2)
          && typeof data.countdown==='number') setFrame(data as unknown as Frame);
      });
    } catch {fail('Não foi possível conectar. Confira o endereço e tente novamente.');}
  };
  const leaveRoom = () => {stop();setPausedState(false);setRoomIp(null);setLevel(null);setFrame(null);setBusy(false);setMessage('Conectem os dois celulares ao mesmo Wi-Fi.');};
  useEffect(() => {
    leaveRoomRef.current = () => { if (!busy) return false; leaveRoom(); return true; };
  });
  const inRace = !!(level && frame);
  const raceLand = inRace && landscape;
  const finished = inRace && frame!.winner !== null;
  const iWant = !!frame?.wants?.[player];
  const opponentWants = !!frame?.wants?.[1-player];
  return <ScrollView style={styles.page} contentContainerStyle={[styles.content, raceLand && styles.contentLand]} onLayout={e=>setWidth(e.nativeEvent.layout.width-40)}>
    {!inRace && <Text style={styles.title}>Multijogador</Text>}
    {raceLand ? null : inRace ? (
      <View style={styles.raceBar}>
        <Text style={styles.raceHint}>{message}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Pausar" style={({pressed})=>[styles.pauseButton,pressed&&{opacity:0.8}]} onPress={()=>setPaused(true)}>
          <GameIcon name="pause" size={22} color="#F8FAFC" />
        </Pressable>
      </View>
    ) : (
      <Text style={styles.text}>{message}</Text>
    )}
    {!busy && <>
      <TextInput style={styles.input} accessibilityLabel="Endereço da sala" placeholder="Ex.: 192.168.1.10" placeholderTextColor="#94A3B8" value={address} onChangeText={setAddress} keyboardType="decimal-pad" autoCapitalize="none" />
      <Pressable accessibilityRole="button" style={styles.button} onPress={join}><Text style={styles.label}>Entrar na sala</Text></Pressable>
      <Text style={styles.optionsLabel}>Tamanho do labirinto</Text>
      <View style={styles.sizeRow}>
        {(Object.keys(PROCEDURAL_PRESETS) as ProceduralSize[]).map(key=>{
          const preset=PROCEDURAL_PRESETS[key];
          const selected=roomSize===key;
          return <Pressable key={key} accessibilityRole="button" style={[styles.sizeChip, selected && styles.sizeChipActive]} onPress={()=>setRoomSize(key)}>
            <Text style={[styles.sizeChipText, selected && styles.sizeChipTextActive]}>{preset.cols}×{preset.rows}</Text>
          </Pressable>;
        })}
      </View>
      <View style={styles.seedRow}>
        <Text style={styles.seedText}>Seed: #{roomSeed}</Text>
        <Pressable accessibilityRole="button" style={styles.seedButton} onPress={()=>setRoomSeed(Math.floor(Math.random()*1000000))}>
          <Text style={styles.seedButtonText}>Mudar seed</Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" style={styles.button} onPress={host}><Text style={styles.label}>Criar sala</Text></Pressable>
    </>}
    {level && frame && <View style={landscape ? styles.landRow : styles.portraitCol}>
      <View style={styles.boardBox}>
        <MazeBoard level={level} ball={frame.balls[player]} opponent={frame.balls[1-player]} maxWidth={landscape ? Math.max(200, winW - 48 - 170) : Math.min(width,600)} maxHeight={landscape ? Math.max(160, winH - 48) : 420}/>
        {frame.countdown>0 && <View style={styles.countdownOverlay} pointerEvents="none"><Text style={styles.countdownText}>{frame.countdown}</Text></View>}
      </View>
      {landscape && <View style={styles.landSide}>
        <Pressable accessibilityRole="button" accessibilityLabel="Pausar" style={({pressed})=>[styles.pauseButton,pressed&&{opacity:0.8}]} onPress={()=>setPaused(true)}>
          <GameIcon name="pause" size={22} color="#F8FAFC" />
        </Pressable>
        <View style={styles.spacer} />
        <Pressable accessibilityRole="button" style={styles.button} onPress={leaveRoom}><Text style={styles.label}>Sair da sala</Text></Pressable>
      </View>}
      {!landscape && frame.winner===null && !frame.countdown && <VirtualTiltControls onChangeTilt={setManualTilt} isSensorAvailable={isSensorAvailable}/>}
    </View>}
    {busy && roomIp && !level && <Pressable accessibilityRole="button" style={styles.button} onPress={()=>{Share.share({message:'Entre na minha sala do Tilt Maze (Multijogador). Conecte no mesmo Wi-Fi e digite este endereço: '+roomIp});}}><Text style={styles.label}>Compartilhar endereço</Text></Pressable>}
    {!raceLand && <View style={styles.spacer} />}
    {raceLand ? null : busy ? <Pressable accessibilityRole="button" style={styles.button} onPress={leaveRoom}><Text style={styles.label}>Sair da sala</Text></Pressable>
      : <Pressable accessibilityRole="button" style={styles.button} onPress={()=>{stop();router.dismissTo('/play');}}><Text style={styles.label}>Voltar ao menu</Text></Pressable>}
    <Modal visible={paused && !finished && !inSettings} transparent animationType="fade" onRequestClose={()=>setPaused(false)}>
      <View style={styles.modalBackdrop}>
        <ScrollView style={[styles.modalScroll,{maxHeight:winH-32}]} contentContainerStyle={styles.modalCard} showsVerticalScrollIndicator={false}>
          <Text style={styles.modalBadge}>PAUSA</Text>
          <Text style={styles.modalTitle}>Corrida pausada</Text>
          <Text style={styles.modalText}>A corrida continua para o adversário. Seus controles ficam parados até você retomar.</Text>
          <Pressable accessibilityRole="button" style={[styles.button,styles.modalButton]} onPress={()=>setPaused(false)}><Text style={styles.label}>Retomar</Text></Pressable>
          <Pressable accessibilityRole="button" style={[styles.button,styles.modalButton,styles.buttonDark]} onPress={()=>{setInSettings(true);router.push('/settings');}}><Text style={styles.label}>Configurações</Text></Pressable>
          <Pressable accessibilityRole="button" style={[styles.button,styles.modalButton,styles.buttonDark]} onPress={leaveRoom}><Text style={styles.label}>Sair da sala</Text></Pressable>
        </ScrollView>
      </View>
    </Modal>
    <Modal visible={finished} transparent animationType="fade" onRequestClose={()=>{}}>
      <View style={styles.modalBackdrop}>
        <ScrollView style={[styles.modalScroll,{maxHeight:winH-32}]} contentContainerStyle={styles.modalCard} showsVerticalScrollIndicator={false}>
          <Text style={styles.resultTitle}>{frame?.winner===2 ? 'Empate!' : frame?.winner===player ? 'Você Venceu!' : 'Você Perdeu'}</Text>
          {opponentWants && <Text style={styles.modalText}>O adversário quer jogar de novo!</Text>}
          <Pressable accessibilityRole="button" disabled={iWant} style={[styles.button,styles.modalButton,iWant&&styles.buttonDisabled]} onPress={()=>requestRematch.current()}><Text style={styles.label}>{iWant ? 'Aguardando o adversário…' : 'Jogar novamente'}</Text></Pressable>
          <Pressable accessibilityRole="button" style={[styles.button,styles.modalButton,styles.buttonDark]} onPress={leaveRoom}><Text style={styles.label}>Sair da sala</Text></Pressable>
        </ScrollView>
      </View>
    </Modal>
  </ScrollView>;
}
const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:'#090D16'},
  content:{flexGrow:1,padding:20,paddingTop:48,paddingBottom:56,gap:16,alignItems:'stretch'},
  spacer:{flexGrow:1},
  contentLand:{padding:16,paddingTop:16,paddingBottom:16,gap:0},
  landRow:{flexDirection:'row',alignItems:'stretch',justifyContent:'center',gap:16},
  landSide:{width:154,justifyContent:'flex-start'},
  portraitCol:{gap:16},
  modalScroll:{width:'100%',maxWidth:380,flexGrow:0},
  raceBar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
  raceHint:{flex:1,color:'#CBD5E1',fontSize:14,lineHeight:20},
  pauseButton:{width:42,height:42,borderRadius:12,backgroundColor:'#1E293B',borderWidth:1,borderColor:'#334155',alignItems:'center',justifyContent:'center'},
  boardBox:{alignSelf:'center',position:'relative'},
  countdownOverlay:{position:'absolute',top:0,left:0,right:0,bottom:0,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(9, 13, 22, 0.55)',zIndex:200},
  countdownText:{color:'#F8FAFC',fontSize:120,fontWeight:'900',textShadowColor:'#0284C7',textShadowOffset:{width:0,height:4},textShadowRadius:12},
  modalBackdrop:{flex:1,backgroundColor:'rgba(9, 13, 22, 0.85)',alignItems:'center',justifyContent:'center',padding:22},
  modalCard:{width:'100%',backgroundColor:'#131C2E',borderRadius:20,padding:22,borderWidth:1,borderColor:'#334155',alignItems:'stretch',gap:12},
  modalBadge:{color:'#38BDF8',fontSize:12,fontWeight:'800',letterSpacing:1.2,textAlign:'center'},
  modalTitle:{color:'#F8FAFC',fontSize:22,fontWeight:'800',textAlign:'center'},
  resultTitle:{color:'#F8FAFC',fontSize:30,fontWeight:'900',textAlign:'center',marginBottom:6},
  modalText:{color:'#CBD5E1',fontSize:14,lineHeight:20,textAlign:'center'},
  modalButton:{width:'100%'},
  buttonDark:{backgroundColor:'#1E293B'},
  buttonDisabled:{opacity:0.6},
  title:{color:'#F8FAFC',fontSize:22,fontWeight:'800',textAlign:'center'},
  text:{color:'#CBD5E1',fontSize:16,lineHeight:24,textAlign:'center'},
  button:{backgroundColor:'#075985',padding:16,borderRadius:12,minHeight:48},
  optionsLabel:{color:'#94A3B8',fontSize:13,fontWeight:'700',marginTop:24},
  sizeRow:{flexDirection:'row',gap:8},
  sizeChip:{flex:1,backgroundColor:'#1E293B',borderRadius:10,paddingVertical:10,borderWidth:1,borderColor:'#334155'},
  sizeChipActive:{backgroundColor:'rgba(2,132,199,0.25)',borderColor:'#38BDF8'},
  sizeChipText:{color:'#94A3B8',fontSize:13,fontWeight:'700',textAlign:'center'},
  sizeChipTextActive:{color:'#38BDF8'},
  seedRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:'#1E293B',borderRadius:12,padding:12},
  seedText:{color:'#F8FAFC',fontSize:16,fontWeight:'700'},
  seedButton:{backgroundColor:'#334155',borderRadius:10,paddingVertical:8,paddingHorizontal:12},
  seedButtonText:{color:'#E2E8F0',fontSize:13,fontWeight:'700'},
  label:{color:'#FFFFFF',fontSize:16,fontWeight:'700',textAlign:'center'},
  input:{backgroundColor:'#1E293B',color:'#FFFFFF',padding:16,borderRadius:12,fontSize:18},
});
