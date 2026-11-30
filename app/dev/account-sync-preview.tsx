import { ScrollView, StyleSheet, Text, View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { AccountSyncCard } from "@/components/account/AccountSyncCard";
import { useHomeColors } from "@/theme/useHomeColors";
import { useThemeStore } from "@/stores/themeStore";
import type { HomeColors } from "@/theme/home";

export default function AccountSyncPreview(){
 const router=useRouter();const colors=useHomeColors();const styles=createStyles(colors);const setColorScheme=useThemeStore(s=>s.setColorScheme);
 if(!__DEV__)return null;
 const user={id:"preview",displayName:"Clash One Player",email:"player@example.com"};
 return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
  <Text style={styles.title}>Account & sync preview</Text><View style={styles.themeRow}><Pressable accessibilityRole="button" accessibilityLabel="Preview dark theme" onPress={()=>setColorScheme("dark")}><Text style={styles.link}>Dark</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Preview light theme" onPress={()=>setColorScheme("light")}><Text style={styles.link}>Light</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Close preview" onPress={()=>router.back()}><Text style={styles.link}>Close</Text></Pressable></View>
  <Text style={styles.label}>Hydrating</Text><AccountSyncCard state="hydrating"/>
  <Text style={styles.label}>Signed out</Text><AccountSyncCard state="signed_out"/>
  <Text style={styles.label}>Synced</Text><AccountSyncCard state="signed_in" user={user} syncStatus="synced" lastSyncedAt={Date.now()-120000}/>
  <Text style={styles.label}>Syncing</Text><AccountSyncCard state="signed_in" user={user} syncStatus="syncing"/>
  <Text style={styles.label}>Offline / pending</Text><AccountSyncCard state="signed_in" user={user} syncStatus="offline" pendingChanges={3}/>
  <Text style={styles.label}>Error</Text><AccountSyncCard state="signed_in" user={user} syncStatus="error"/>
  <Text style={styles.label}>Session expired</Text><AccountSyncCard state="session_expired" user={user} syncStatus="session_expired"/>
 </ScrollView>;
}
const createStyles=(colors:HomeColors)=>StyleSheet.create({screen:{flex:1,backgroundColor:colors.background},content:{paddingVertical:24,gap:12},title:{marginHorizontal:16,color:colors.textPrimary,fontSize:22,fontWeight:"900"},themeRow:{marginHorizontal:16,flexDirection:"row",gap:24},link:{color:colors.gold,fontWeight:"800"},label:{marginTop:8,marginHorizontal:16,color:colors.textSecondary,fontSize:12,fontWeight:"800"}});
