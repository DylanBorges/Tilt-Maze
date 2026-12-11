import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Network from 'expo-network';
import TcpSocket from 'react-native-tcp-socket';
import type Socket from 'react-native-tcp-socket/lib/types/Socket';
import type Server from 'react-native-tcp-socket/lib/types/Server';
import { MazeBoard } from './MazeBoard';
import { RoomQr } from './RoomQr';
import { QrScanner } from './QrScanner';
import { NfcReader } from './NfcReader';
import { tiltNfc } from '../../modules/tilt-nfc';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { buildRoomCode, parseRoomCode } from '../game/roomLink';
import { GameIcon } from './GameIcon';
import { VirtualTiltControls } from './VirtualTiltControls';
import { useGame } from '../context/GameContext';
import { useTiltSensor } from '../sensors/useTiltSensor';
import { createRaceLevel, createReverseLevel, isProceduralSize } from '../game/raceLevel';
import { PROCEDURAL_PRESETS, ProceduralSize } from '../game/mazeGenerator';

import { createInitialBallState, stepBallPhysics } from '../game/engine';
import { predictBall, SIM_STEP, VisualSmoother } from '../game/netcode';
import { BallState, LevelDefinition, Vector2D } from '../types/game';

const PORT = 43871;
/** Estado da corrida que muda pouco (contagem, vencedor, revanche); as bolinhas ficam fora do React. */
type RaceMeta = { winner: number | null; countdown: number; wants: boolean[] };
type Snapshot = { balls: BallState[]; at: number; id: number };
type RaceView = { me: BallState; opp: BallState };
type RaceViewSource = React.MutableRefObject<(() => RaceView | null) | null>;
const ZERO_TILT: Vector2D = { x: 0, y: 0 };
const SEND_INTERVAL_MS = 33; // ~30 envios por segundo, em ambos os lados
const sameMeta = (a: RaceMeta | null, b: RaceMeta) =>
  !!a && a.winner === b.winner && a.countdown === b.countdown && a.wants[0] === b.wants[0] && a.wants[1] === b.wants[1];
const round4 = (v: number) => Math.round(v * 10000) / 10000;
const roundBall = (b: BallState): BallState => ({ x: round4(b.x), y: round4(b.y), vx: round4(b.vx), vy: round4(b.vy), radius: b.radius });

/**
 * Desenha a corrida na taxa da tela, lendo as bolinhas de uma referência.
 * Assim, só o tabuleiro é redesenhado a cada quadro, e não a tela inteira do multijogador.
 */
const RaceBoard = memo(function RaceBoard({ level, view, maxWidth, maxHeight }: { level: LevelDefinition; view: RaceViewSource; maxWidth: number; maxHeight: number }) {
  const [balls, setBalls] = useState<RaceView | null>(null);
  useEffect(() => {
    let id = 0;
    const loop = () => {
      const next = view.current?.();
      if (next) setBalls(next);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [view]);
  if (!balls) return null;
  return <MazeBoard level={level} ball={balls.me} opponent={balls.opp} maxWidth={maxWidth} maxHeight={maxHeight} />;
});
export default function LanRace() {
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const landscape = winW > winH;
  const { settings } = useGame();
  const [address, setAddress] = useState('');
  const [scanning, setScanning] = useState(false);
  const [nfcReading, setNfcReading] = useState(false);
  // NFC só é oferecido se o aparelho tem o chip (o módulo nativo existe e o estado não é 'unsupported')
  const nfcAvailable = tiltNfc !== null && tiltNfc.getState() !== 'unsupported';
  // Endereço lido no QR code, aguardando o jogador confirmar que quer entrar
  const [pendingRoom, setPendingRoom] = useState<string | null>(null);
  const [message, setMessage] = useState('Conectem os dois celulares ao mesmo Wi-Fi.');
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState<LevelDefinition | null>(null);
  const [frame, setFrame] = useState<RaceMeta | null>(null);
  const metaRef = useRef<RaceMeta | null>(null);
  const publishMeta = (meta: RaceMeta) => {
    if (sameMeta(metaRef.current, meta)) return;
    metaRef.current = meta;
    setFrame(meta);
  };
  // Estado vivo da corrida, lido a cada quadro pelo tabuleiro sem passar pelo React
  const net = useRef<{ hostBalls: BallState[] | null; simAt: number; snap: Snapshot | null; rtt: number }>({ hostBalls: null, simAt: 0, snap: null, rtt: 0 });
  const lastAck = useRef(0);
  const viewRef = useRef<(() => RaceView | null) | null>(null);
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
  const { tiltRef, setManualTilt, isSensorAvailable, captureNeutral } = useTiltSensor({enabled:!!level,settings,trackPreview:false});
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
    metaRef.current = null;
    net.current = { hostBalls: null, simAt: 0, snap: null, rtt: 0 };
    lastAck.current = 0;
    if (interval.current) clearInterval(interval.current);
    interval.current = null;
    socket.current?.destroy(); socket.current = null;
    server.current?.close(); server.current = null;
  };
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      // Sala criada e ainda sem convidado: mantém aberta para dar tempo de enviar o IP (ex.: WhatsApp).
      // Sem sala aberta (ex.: pedido de permissão da câmera), não há nada para encerrar.
      if(!server.current && !socket.current) return;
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
      const reverse=createReverseLevel(map);
      server.current=TcpSocket.createServer(s=>{
        if(socket.current) {s.destroy(); return;}
        socket.current=s;
        const wants=[false,false];
        listen(s,data=>{
          if(data.type==='input' && typeof data.x==='number' && typeof data.y==='number' && Number.isFinite(data.x) && Number.isFinite(data.y)) {
            remoteTilt.current={x:Math.max(-1.8,Math.min(1.8,data.x)),y:Math.max(-1.8,Math.min(1.8,data.y))}; lastInput.current=Date.now();
            // Devolve o carimbo de tempo do convidado para ele medir o atraso real da conexão
            if(typeof data.t==='number' && Number.isFinite(data.t)) lastAck.current=data.t;
          }
          if(data.type==='rematch') wants[1]=true;
        });
        send(s,{type:'map',seed,size});
        setLevel(map); setMessage('Você começa no lado azul. Alcance o círculo verde.');
        let balls=[createInitialBallState(map),createInitialBallState(reverse)];
        let winner: number|null=null;
        let start=Date.now()+3000;
        // Simulação em passo fixo (60 Hz): o jogo não desacelera se o timer atrasar ou a tela demorar a desenhar
        let last=performance.now();
        let acc=0;
        let lastSend=0;
        let lastSig='';
        net.current.hostBalls=balls; net.current.simAt=last;
        publishMeta({winner,countdown:3,wants:[false,false]});
        requestRematch.current=()=>{wants[0]=true;};
        interval.current=setInterval(()=>{
          const now=performance.now();
          acc+=Math.min(0.1,(now-last)/1000); last=now;
          if(winner!==null && wants[0] && wants[1]) {
            balls=[createInitialBallState(map),createInitialBallState(reverse)];
            winner=null; start=Date.now()+3000; wants[0]=false; wants[1]=false; remoteTilt.current={x:0,y:0}; acc=0;
          }
          const countdown=Math.max(0,Math.ceil((start-Date.now())/1000));
          let steps=0;
          while(acc>=SIM_STEP && steps<6) {
            acc-=SIM_STEP; steps++;
            if(countdown===0 && winner===null) {
              const inputs=[pausedRef.current?ZERO_TILT:tiltRef.current,Date.now()-lastInput.current<500?remoteTilt.current:ZERO_TILT];
              const results=balls.map((ball,i)=>stepBallPhysics(ball,i===0?map:reverse,inputs[i],SIM_STEP,1));
              balls=results.map(r=>r.ball);
              if(results[0].reachedGoal && results[1].reachedGoal) winner=2;
              else if(results[0].reachedGoal) winner=0;
              else if(results[1].reachedGoal) winner=1;
            }
          }
          if(steps>=6) acc=0;
          net.current.hostBalls=balls; net.current.simAt=now-acc*1000;
          const meta={winner,countdown,wants:[wants[0],wants[1]]};
          publishMeta(meta);
          const sig=`${winner}|${countdown}|${wants[0]}|${wants[1]}`;
          if(sig!==lastSig || now-lastSend>=30) {
            lastSig=sig; lastSend=now;
            send(s,{type:'frame',balls:balls.map(roundBall),...meta,ack:lastAck.current});
          }
        },16);
      });
      server.current.on('error',()=>fail('Não foi possível abrir a sala. Tente novamente.'));
      server.current.listen({port:PORT,host:ip},()=>setMessage('Sala criada: '+ip+' — informe este endereço ao outro jogador.'));
    } catch {fail('Conecte o celular ao Wi-Fi para criar a sala.');}
  };
  // `target` vem do QR code; sem ele, usa o endereço digitado
  const join = (target?: string) => {
    const ip=(target ?? address).trim();
    if(!TcpSocket.isIPv4(ip)) {setMessage('Digite o endereço IP mostrado no celular que criou a sala.');return;}
    if(target) setAddress(ip);
    stop(); closed.current=false; setBusy(true);setPlayer(1);setMessage('Conectando…');
    try {
      const s=TcpSocket.createConnection({host:ip,port:PORT,connectTimeout:10000},()=>{
        interval.current=setInterval(()=>{
          const tilt=pausedRef.current?ZERO_TILT:tiltRef.current;
          send(s,{type:'input',x:round4(tilt.x),y:round4(tilt.y),t:Date.now()});
        },SEND_INTERVAL_MS);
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
          && typeof data.countdown==='number') {
          const n=net.current;
          n.snap={balls:data.balls as BallState[],at:performance.now(),id:(n.snap?.id??0)+1};
          if(typeof data.ack==='number' && data.ack>0) {
            const sample=Math.min(400,Math.max(0,Date.now()-data.ack));
            n.rtt=n.rtt>0?n.rtt*0.8+sample*0.2:sample;
          }
          const wants=Array.isArray(data.wants)?[!!data.wants[0],!!data.wants[1]]:[false,false];
          publishMeta({winner:data.winner as number|null,countdown:data.countdown,wants});
        }
      });
    } catch {fail('Não foi possível conectar. Confira o endereço e tente novamente.');}
  };
  const waitingForGuest = busy && !!roomIp && !level;
  useEffect(() => {
    if (!waitingForGuest || !roomIp) return;
    activateKeepAwakeAsync('tilt-room');
    const emitting = tiltNfc !== null && tiltNfc.getState() === 'ready' && tiltNfc.startEmulating(buildRoomCode(roomIp));
    return () => {
      deactivateKeepAwake('tilt-room');
      if (emitting) tiltNfc?.stopEmulating();
    };
  }, [waitingForGuest, roomIp]);

  const leaveRoom = () => {stop();setPausedState(false);setRoomIp(null);setLevel(null);setFrame(null);setBusy(false);setMessage('Conectem os dois celulares ao mesmo Wi-Fi.');};
  useEffect(() => {
    leaveRoomRef.current = () => {
      if (scanning) { setScanning(false); return true; }
      if (nfcReading) { setNfcReading(false); return true; }
      if (pendingRoom) { setPendingRoom(null); return true; }
      if (!busy) return false;
      leaveRoom();
      return true;
    };
  });
  // Monta, a cada quadro, a posição das duas bolinhas na tela.
  // Anfitrião: usa a própria simulação. Convidado: projeta o último estado recebido à frente,
  // com a mesma física do jogo, para o movimento ficar contínuo mesmo com a rede oscilando.
  useEffect(() => {
    if (!level) { viewRef.current = null; return; }
    const reverse = createReverseLevel(level);
    const smoothMe = new VisualSmoother();
    const smoothOpp = new VisualSmoother();
    let lastSnapId = -1;
    let lastNow = performance.now();
    viewRef.current = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;
      const meta = metaRef.current;
      const state = net.current;
      const live = !!meta && meta.countdown === 0 && meta.winner === null;
      const myTilt = pausedRef.current ? ZERO_TILT : tiltRef.current;
      if (player === 0) {
        const balls = state.hostBalls;
        if (!balls) return null;
        if (!live) return { me: balls[0], opp: balls[1] };
        const ahead = Math.min(0.05, Math.max(0, (now - state.simAt) / 1000));
        const remote = Date.now() - lastInput.current < 500 ? remoteTilt.current : ZERO_TILT;
        return { me: predictBall(balls[0], level, myTilt, ahead), opp: predictBall(balls[1], reverse, remote, ahead) };
      }
      const snap = state.snap;
      if (!snap) return null;
      const changed = snap.id !== lastSnapId;
      lastSnapId = snap.id;
      if (!live) {
        smoothMe.reset(); smoothOpp.reset();
        return { me: snap.balls[1], opp: snap.balls[0] };
      }
      const elapsed = Math.max(0, (now - snap.at) / 1000);
      const me = predictBall(snap.balls[1], reverse, myTilt, elapsed + state.rtt / 1000);
      const opp = predictBall(snap.balls[0], level, ZERO_TILT, elapsed);
      return { me: smoothMe.apply(me, dt, changed), opp: smoothOpp.apply(opp, dt, changed) };
    };
    return () => { viewRef.current = null; };
  }, [level, player, tiltRef]);
  const inRace = !!(level && frame);
  const raceLand = inRace && landscape;
  const finished = inRace && frame!.winner !== null;
  const iWant = !!frame?.wants?.[player];
  const opponentWants = !!frame?.wants?.[1-player];
  return <View style={styles.root}>
  <ScrollView style={styles.page} contentContainerStyle={[styles.content, raceLand && styles.contentLand]} onLayout={e=>setWidth(e.nativeEvent.layout.width-40)}>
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
      <Pressable accessibilityRole="button" style={styles.button} onPress={()=>join()}><Text style={styles.label}>Entrar na sala</Text></Pressable>
      <Pressable accessibilityRole="button" style={[styles.button,styles.buttonDark]} onPress={()=>setScanning(true)}><Text style={styles.label}>Escanear QR code</Text></Pressable>
      {nfcAvailable && <Pressable accessibilityRole="button" style={[styles.button,styles.buttonDark]} onPress={()=>setNfcReading(true)}><Text style={styles.label}>Encostar para entrar (NFC)</Text></Pressable>}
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
        <RaceBoard level={level} view={viewRef} maxWidth={landscape ? Math.max(200, winW - 48 - 170) : Math.min(width,600)} maxHeight={landscape ? Math.max(160, winH - 48) : 420}/>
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
    {busy && roomIp && !level && <>
      <RoomQr value={buildRoomCode(roomIp)} size={240} />
      <Text style={styles.text}>O outro jogador pode escanear este QR code em “Escanear QR code”.{nfcAvailable ? ' Ou encostar o celular dele no seu, em “Encostar para entrar (NFC)”, com esta tela ligada.' : ''}</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={()=>{Share.share({message:'Entre na minha sala do Tilt Maze (Multijogador). Conecte no mesmo Wi-Fi e digite este endereço: '+roomIp});}}><Text style={styles.label}>Compartilhar endereço</Text></Pressable>
    </>}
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
  </ScrollView>
  {nfcReading && <NfcReader
    onClose={()=>setNfcReading(false)}
    onRead={text=>{
      const ip=parseRoomCode(text);
      setNfcReading(false);
      if(ip) setPendingRoom(ip);
      else setMessage('Esse aparelho não está com uma sala do Tilt Maze aberta.');
    }}
  />}
  {scanning && <QrScanner
    onClose={()=>setScanning(false)}
    onScanned={text=>{
      const ip=parseRoomCode(text);
      setScanning(false);
      if(ip) setPendingRoom(ip);
      else setMessage('Esse QR code não é de uma sala do Tilt Maze.');
    }}
  />}
  <Modal visible={!!pendingRoom} transparent animationType="fade" onRequestClose={()=>setPendingRoom(null)}>
    <View style={styles.modalBackdrop}>
      <ScrollView style={[styles.modalScroll,{maxHeight:winH-32}]} contentContainerStyle={styles.modalCard} showsVerticalScrollIndicator={false}>
        <Text style={styles.modalTitle}>Deseja entrar na partida?</Text>
        <Text style={styles.modalText}>Sala encontrada em {pendingRoom}. Confirme que os dois celulares estão no mesmo Wi-Fi.</Text>
        <Pressable accessibilityRole="button" style={[styles.button,styles.modalButton]} onPress={()=>{const ip=pendingRoom; setPendingRoom(null); if(ip) join(ip);}}><Text style={styles.label}>Sim, entrar</Text></Pressable>
        <Pressable accessibilityRole="button" style={[styles.button,styles.modalButton,styles.buttonDark]} onPress={()=>setPendingRoom(null)}><Text style={styles.label}>Cancelar</Text></Pressable>
      </ScrollView>
    </View>
  </Modal>
  </View>;
}
const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:'#090D16'},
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
