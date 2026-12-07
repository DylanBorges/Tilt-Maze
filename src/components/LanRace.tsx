import React from 'react';
import { Text, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
export default function LanRace() {
 const router=useRouter();
 return <View style={{flex:1,backgroundColor:'#090D16',padding:24,paddingTop:60,gap:24}}>
 <Text style={{color:'white',fontSize:22}}>Corrida entre Amigos</Text>
 <Text style={{color:'white',fontSize:16}}>Para criar ou entrar em uma sala, use o aplicativo instalado nos dois celulares.</Text>
 <Pressable onPress={()=>router.back()}><Text style={{color:'#38BDF8',fontSize:18}}>Voltar ao menu</Text></Pressable>
 </View>;
}
