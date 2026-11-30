import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { AccountHeader } from "@/components/account/AccountHeader";
import { AccountSyncSheets, DeleteAccountSheet, SyncConflictSheet } from "@/components/account/AccountSyncSheets";
import { SyncStatusPill } from "@/components/account/SyncStatusPill";
import { PrimaryButton, SecondaryButton, StatusBanner } from "@/components/auth/AuthPrimitives";
import { useAuthStore } from "@/stores/authStore";
import { useSyncStore } from "@/stores/syncStore";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { formatTimeAgo } from "@/utils/formatTimeAgo";

export default function SyncScreen(){
 const router=useRouter();const colors=useHomeColors();const styles=useMemo(()=>createStyles(colors),[colors]);
 const user=useAuthStore(s=>s.user);const authStatus=useAuthStore(s=>s.status);const signOut=useAuthStore(s=>s.signOut);const deleteAccount=useAuthStore(s=>s.deleteAccount);
 const sync=useSyncStore(s=>s);const [showDelete,setShowDelete]=useState(false);const [showConflict,setShowConflict]=useState(Boolean(sync.conflict));const [showSignOut,setShowSignOut]=useState(false);
 const syncedLabel=sync.lastSyncedAt?formatTimeAgo(sync.lastSyncedAt)+" ago":"Not synced yet";
 const doSignOut=async()=>{try{await signOut();setShowSignOut(false);}catch{}};
 return <SafeAreaView style={styles.screen} edges={["top"]}><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
  <AccountHeader title="Account & sync" icon="cloud-outline" onBack={()=>router.back()}/>
  <View style={styles.hero}>
   <View style={styles.profile}><View style={styles.avatar}><Ionicons name="person" size={22} color={colors.gold}/></View><View style={styles.profileCopy}><Text style={styles.name} numberOfLines={1}>{user?.displayName??"Clash One account"}</Text><Text style={styles.email} numberOfLines={1}>{user?.email??"Account details unavailable"}</Text></View></View>
   <SyncStatusPill status={authStatus==="session_expired"?"session_expired":sync.status} pendingChanges={sync.pendingChanges} lastSyncedLabel={sync.lastSyncedAt?formatTimeAgo(sync.lastSyncedAt)+" ago":undefined}/>
   <PrimaryButton label={sync.status==="syncing"?"Syncing…":"Sync now"} loading={sync.status==="syncing"} disabled={sync.status==="offline"||sync.status==="pending"||authStatus!=="signed_in"} onPress={()=>void sync.syncNow()}/>
   {sync.error?<StatusBanner message={sync.error}/>:null}
  </View>
  <View style={styles.section}><Text style={styles.sectionTitle}>Sync options</Text><View style={styles.group}>
   <View style={styles.row}><View style={styles.rowCopy}><Text style={styles.rowTitle}>Auto-sync</Text><Text style={styles.rowSub}>Sync changes when they are available</Text></View><Switch value={sync.autoSync} onValueChange={sync.setAutoSync} trackColor={{false:colors.borderStrong,true:colors.gold+"88"}} thumbColor={sync.autoSync?colors.gold:colors.surfaceRaised} accessibilityLabel="Auto-sync"/></View>
   <View style={styles.divider}/><View style={styles.row}><View style={styles.rowCopy}><Text style={styles.rowTitle}>Sync on Wi-Fi only</Text><Text style={styles.rowSub}>Avoid using mobile data</Text></View><Switch value={sync.wifiOnly} onValueChange={sync.setWifiOnly} trackColor={{false:colors.borderStrong,true:colors.gold+"88"}} thumbColor={sync.wifiOnly?colors.gold:colors.surfaceRaised} accessibilityLabel="Sync on Wi-Fi only"/></View>
  </View></View>
  <View style={styles.section}><Text style={styles.sectionTitle}>Villages</Text><View style={styles.group}>{sync.villages.length?sync.villages.map((v,i)=><View key={v.id}><View style={styles.villageRow}><View style={styles.villageAvatar}><Text style={styles.th}>TH{v.townHallLevel}</Text></View><View style={styles.rowCopy}><Text style={styles.rowTitle} numberOfLines={1}>{v.name}</Text><Text style={styles.rowSub}>{v.lastSyncedAt?formatTimeAgo(v.lastSyncedAt)+" ago": "Waiting for first sync"}</Text></View><Ionicons name={v.status==="synced"?"checkmark-circle":v.status==="error"?"alert-circle":"cloud-outline"} size={19} color={v.status==="synced"?colors.success:v.status==="error"?colors.danger:colors.textSecondary}/></View>{i<sync.villages.length-1?<View style={styles.divider}/>:null}</View>):<View style={styles.empty}><Ionicons name="home-outline" size={22} color={colors.textMuted}/><Text style={styles.rowSub}>Village sync details will appear here.</Text></View>}</View><Text style={styles.footer}>Only village upgrades and settings are synced.</Text></View>
  <View style={styles.section}><Text style={styles.sectionTitle}>Account</Text><View style={styles.group}>
   <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={()=>setShowSignOut(true)} style={styles.dangerRow}><Ionicons name="log-out-outline" size={19} color={colors.danger}/><Text style={styles.dangerText}>Sign out</Text></Pressable>
   <View style={styles.divider}/><Pressable accessibilityRole="button" accessibilityLabel="Delete account" onPress={()=>setShowDelete(true)} style={styles.dangerRow}><Ionicons name="trash-outline" size={19} color={colors.danger}/><Text style={styles.dangerText}>Delete account</Text></Pressable>
  </View></View>
  <Text style={styles.lastSynced}>Last synced: {syncedLabel}</Text>
 </ScrollView>
 <AccountSyncSheets.DeleteAccountSheet visible={showDelete} onClose={()=>setShowDelete(false)} onConfirm={()=>void deleteAccount().then(()=>setShowDelete(false)).catch(()=>undefined)}/>
 <SyncConflictSheet visible={showConflict} conflict={sync.conflict} onClose={()=>setShowConflict(false)} onContinue={(choice)=>{void sync.resolveConflict(choice);setShowConflict(false);}}/>
 <ConfirmSignOut visible={showSignOut} onCancel={()=>setShowSignOut(false)} onConfirm={()=>void doSignOut()}/>
 </SafeAreaView>;
}
function ConfirmSignOut({visible,onCancel,onConfirm}:{visible:boolean;onCancel:()=>void;onConfirm:()=>void}){
 const colors=useHomeColors();const styles=useMemo(()=>createStyles(colors),[colors]);if(!visible)return null;
 return <View style={styles.confirmOverlay}><View style={styles.confirmCard}><Text style={styles.confirmTitle}>Sign out?</Text><Text style={styles.rowSub}>Your village data on this device will remain available.</Text><View style={styles.confirmActions}><SecondaryButton label="Cancel" onPress={onCancel}/><Pressable accessibilityRole="button" accessibilityLabel="Confirm sign out" onPress={onConfirm} style={styles.confirmButton}><Text style={styles.dangerText}>Sign out</Text></Pressable></View></View></View>;
}
const createStyles=(colors:HomeColors)=>StyleSheet.create({
 screen:{flex:1,backgroundColor:colors.background},content:{paddingHorizontal:16,paddingTop:12,paddingBottom:40,gap:20},
 hero:{padding:16,borderRadius:16,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surface,gap:14},
 profile:{flexDirection:"row",alignItems:"center",gap:12},avatar:{width:44,height:44,borderRadius:22,backgroundColor:colors.surfaceRaised,alignItems:"center",justifyContent:"center"},profileCopy:{flex:1,gap:3},name:{color:colors.textPrimary,fontSize:15,fontWeight:"800"},email:{color:colors.textSecondary,fontSize:12},
 section:{gap:10},sectionTitle:{color:colors.textSecondary,fontSize:12,fontWeight:"800",letterSpacing:0.8,textTransform:"uppercase"},group:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:16,paddingHorizontal:14},
 row:{minHeight:62,flexDirection:"row",alignItems:"center",gap:12},rowCopy:{flex:1,gap:3},rowTitle:{color:colors.textPrimary,fontSize:14,fontWeight:"700"},rowSub:{color:colors.textSecondary,fontSize:12,lineHeight:17},divider:{height:StyleSheet.hairlineWidth,backgroundColor:colors.border},
 villageRow:{minHeight:66,flexDirection:"row",alignItems:"center",gap:12},villageAvatar:{width:38,height:38,borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:colors.surfaceRaised},th:{color:colors.textPrimary,fontSize:10,fontWeight:"800"},empty:{minHeight:80,alignItems:"center",justifyContent:"center",gap:8},footer:{color:colors.textMuted,fontSize:11,lineHeight:16},dangerRow:{minHeight:54,flexDirection:"row",alignItems:"center",gap:12},dangerText:{color:colors.danger,fontSize:14,fontWeight:"700"},lastSynced:{color:colors.textMuted,fontSize:11,textAlign:"center"},
 confirmOverlay:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(0,0,0,0.5)",alignItems:"center",justifyContent:"center",padding:24},confirmCard:{width:"100%",backgroundColor:colors.surface,borderRadius:18,borderWidth:1,borderColor:colors.border,padding:18,gap:14},confirmTitle:{color:colors.textPrimary,fontSize:18,fontWeight:"800"},confirmActions:{flexDirection:"row",alignItems:"center",gap:10},confirmButton:{minHeight:48,flex:1,alignItems:"center",justifyContent:"center",borderRadius:14,backgroundColor:colors.danger+"18"},
});
