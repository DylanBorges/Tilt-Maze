import React, { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Network from 'expo-network';
import TcpSocket from 'react-native-tcp-socket';
import type Socket from 'react-native-tcp-socket/lib/types/Socket';
import type Server from 'react-native-tcp-socket/lib/types/Server';
import { MazeBoard } from './MazeBoard';
import { VirtualTiltControls } from './VirtualTiltControls';
import { useGame } from '../context/GameContext';
import { useTiltSensor } from '../sensors/useTiltSensor';
import { createRaceLevel, isProceduralSize } from '../game/raceLevel';
import { PROCEDURAL_PRESETS, ProceduralSize } from '../game/mazeGenerator';

import { createInitialBallState, stepBallPhysics } from '../game/engine';
import { BallState, LevelDefinition, Vector2D } from '../types/game';

const PORT = 43871;
type Frame = { balls: BallState[]; winner: number | null; countdown: number };
export default function LanRace() {
  const router = useRouter();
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
  const socket = useRef<Socket | null>(null);
  const server = useRef<Server | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const remoteTilt = useRef<Vector2D>({x:0,y:0});
  const lastInput = useRef(0);
  const closed = useRef(false);
  const { tiltRef, setManualTilt, isSensorAvailable } = useTiltSensor({enabled:!!level,settings});
  const leaveRoomRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => leaveRoomRef.current());
    return () => sub.remove();
  }, []);
  const stop = () => {
    closed.current = true;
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
  const fail = (text: string) => {stop(); setRoomIp(null); setBusy(false); setLevel(null); setFrame(null); setMessage(text);};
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
        listen(s,data=>{
          if(data.type==='input' && typeof data.x==='number' && typeof data.y==='number' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
            remoteTilt.current={x:Math.max(-1.8,Math.min(1.8,data.x)),y:Math.max(-1.8,Math.min(1.8,data.y))}; lastInput.current=Date.now();
          }
        });
        send(s,{type:'map',seed,size});
        setLevel(map); setMessage('Você é azul; o adversário é laranja. Alcance a extremidade oposta.');
        let balls=[createInitialBallState(map),createInitialBallState(reverse)];
        let winner: number|null=null;
        const start=Date.now()+3000;
        interval.current=setInterval(()=>{
          const countdown=Math.max(0,Math.ceil((start-Date.now())/1000));
          if(!countdown && winner===null) {
            const inputs=[tiltRef.current,Date.now()-lastInput.current<500?remoteTilt.current:{x:0,y:0}];
            const results=balls.map((ball,i)=>stepBallPhysics(ball,i===0?map:reverse,inputs[i],0.04,1));
            balls=results.map(r=>r.ball);
            if(results[0].reachedGoal && results[1].reachedGoal) winner=2;
            else if(results[0].reachedGoal) winner=0;
            else if(results[1].reachedGoal) winner=1;
          }
          const next={balls,winner,countdown};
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
        interval.current=setInterval(()=>send(s,{type:'input',...tiltRef.current}),40);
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
  const leaveRoom = () => {stop();setRoomIp(null);setLevel(null);setFrame(null);setBusy(false);setMessage('Conectem os dois celulares ao mesmo Wi-Fi.');};
  useEffect(() => {
    leaveRoomRef.current = () => { if (!busy) return false; leaveRoom(); return true; };
  });
  return <ScrollView style={styles.page} contentContainerStyle={styles.content} onLayout={e=>setWidth(e.nativeEvent.layout.width-40)}>
    <Text style={styles.title}>Corrida entre Amigos</Text>
    <Text style={styles.text}>{message}</Text>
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
    {level && frame && <>
      <Text style={styles.title}>{frame.countdown ? 'Começa em '+frame.countdown : frame.winner===null ? 'Corrida em andamento' : frame.winner===2 ? 'Empate!' : frame.winner===player ? 'Você venceu!' : 'O adversário venceu!'}</Text>
      <MazeBoard level={level} ball={frame.balls[player]} opponent={frame.balls[1-player]} maxWidth={Math.min(width,600)} maxHeight={420}/>
      {frame.winner===null && !frame.countdown && <VirtualTiltControls onChangeTilt={setManualTilt} isSensorAvailable={isSensorAvailable}/>}
    </>}
    {busy && roomIp && !level && <Pressable accessibilityRole="button" style={styles.button} onPress={()=>{Share.share({message:'Entre na minha sala do Tilt Maze (Corrida entre Amigos). Conecte no mesmo Wi-Fi e digite este endereço: '+roomIp});}}><Text style={styles.label}>Compartilhar endereço</Text></Pressable>}
    {busy && <Pressable accessibilityRole="button" style={styles.button} onPress={leaveRoom}><Text style={styles.label}>Sair da sala</Text></Pressable>}
    <View style={styles.spacer} />
    <Pressable accessibilityRole="button" style={styles.button} onPress={()=>{stop();router.dismissTo('/play');}}><Text style={styles.label}>Voltar ao menu</Text></Pressable>
  </ScrollView>;
}
const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:'#090D16'},
  content:{flexGrow:1,padding:20,paddingTop:48,paddingBottom:56,gap:16,alignItems:'stretch'},
  spacer:{flexGrow:1},
  title:{color:'#F8FAFC',fontSize:22,fontWeight:'800'},
  text:{color:'#CBD5E1',fontSize:16,lineHeight:24},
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
