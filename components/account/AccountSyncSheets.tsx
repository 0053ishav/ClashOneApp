import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
import { PrimaryButton, SecondaryButton } from "@/components/auth/AuthPrimitives";
import type { SyncConflict } from "@/types/accountSync";
import { formatTimeAgo } from "@/utils/formatTimeAgo";
import { StatusBanner } from "@/components/auth/AuthPrimitives";

export function DeleteAccountSheet({visible,onClose,onConfirm,loading=false,errorMessage}:{visible:boolean;onClose:()=>void;onConfirm:()=>void;loading?:boolean;errorMessage?:string}) {
 const colors=useHomeColors(); const styles=useMemo(()=>createStyles(colors),[colors]); const [confirmation,setConfirmation]=useState("");
 return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.overlay}><Pressable accessibilityRole="button" accessibilityLabel="Close delete account sheet" onPress={onClose} style={styles.backdrop}/><View style={styles.sheet}><View style={styles.handle}/><View style={styles.dangerIcon}><Ionicons name="trash-outline" size={23} color={colors.danger}/></View><Text style={styles.title}>Delete account?</Text><Text style={styles.copy}>This will delete your Clash One account and cloud data. Your locally saved village data on this device will stay here.</Text><Text style={styles.label}>Type DELETE to continue</Text><TextInput accessibilityLabel="Type DELETE to confirm" autoCapitalize="characters" value={confirmation} onChangeText={setConfirmation} placeholder="DELETE" placeholderTextColor={colors.textMuted} style={styles.input}/>{errorMessage?<StatusBanner message={errorMessage}/>:null}<PrimaryButton label="Delete account" disabled={confirmation !== "DELETE" || loading} loading={loading} onPress={onConfirm}/><SecondaryButton label="Keep my account" onPress={onClose}/><Text style={styles.footnote}>Account deletion is not connected yet. No data will be removed from this screen.</Text></View></View></Modal>;
}
export function SyncConflictSheet({visible,conflict,onClose,onContinue}:{visible:boolean;conflict:SyncConflict|null;onClose:()=>void;onContinue:(choice:"device"|"cloud")=>void}) {
 const colors=useHomeColors(); const styles=useMemo(()=>createStyles(colors),[colors]); const [choice,setChoice]=useState<"device"|"cloud">("device");
 if(!conflict) return null;
 return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.overlay}><Pressable accessibilityRole="button" accessibilityLabel="Close sync conflict sheet" onPress={onClose} style={styles.backdrop}/><View style={styles.sheet}><View style={styles.handle}/><Text style={styles.title}>Which data should we keep?</Text><Text style={styles.copy}>Choose the copy to use before syncing. Nothing is overwritten automatically.</Text>{(["device","cloud"] as const).map((item)=>{const selected=choice===item;return <Pressable key={item} accessibilityRole="radio" accessibilityState={{selected}} accessibilityLabel={item==="device"?"This device data":"Cloud backup data"} onPress={()=>setChoice(item)} style={[styles.choice,selected&&styles.choiceSelected]}><Ionicons name={selected?"checkmark-circle":"ellipse-outline"} size={21} color={selected?colors.gold:colors.textMuted}/><View style={styles.choiceCopy}><Text style={styles.choiceTitle}>{item==="device"?"This device":"Cloud backup"}</Text><Text style={styles.choiceMeta}>{item==="device"?conflict.deviceVillageCount:conflict.cloudVillageCount} villages · {item==="device"?(conflict.deviceChangedAt?`Changed ${formatTimeAgo(conflict.deviceChangedAt)} ago`:"Change time unavailable"):(conflict.cloudSyncedAt?`Synced ${formatTimeAgo(conflict.cloudSyncedAt)} ago`:"Sync time unavailable")}</Text></View></Pressable>;})}<PrimaryButton label="Continue" onPress={()=>onContinue(choice)}/><Text style={styles.footnote}>The other copy will not be changed until the sync service confirms your choice.</Text></View></View></Modal>;
}
const createStyles=(colors:HomeColors)=>StyleSheet.create({
 overlay:{flex:1,justifyContent:"flex-end",backgroundColor:colors.black+"8C"},
 backdrop:{...StyleSheet.absoluteFillObject},
 sheet:{backgroundColor:colors.surface,borderTopLeftRadius:24,borderTopRightRadius:24,padding:22,paddingBottom:32,borderWidth:1,borderColor:colors.border,gap:14},
 handle:{alignSelf:"center",width:42,height:4,borderRadius:2,backgroundColor:colors.textMuted,opacity:0.5,marginBottom:4},
 dangerIcon:{width:44,height:44,borderRadius:14,backgroundColor:colors.danger+"18",alignItems:"center",justifyContent:"center"},
 title:{color:colors.textPrimary,fontSize:21,fontWeight:"900"},
 copy:{color:colors.textSecondary,fontSize:14,lineHeight:21},
 label:{color:colors.textPrimary,fontSize:13,fontWeight:"700",marginTop:4},
 input:{minHeight:52,borderWidth:1,borderColor:colors.borderMuted,borderRadius:14,paddingHorizontal:14,color:colors.textPrimary,backgroundColor:colors.surfaceRaised,fontSize:15},
 footnote:{color:colors.textMuted,fontSize:11,lineHeight:16,textAlign:"center"},
 choice:{minHeight:68,borderWidth:1,borderColor:colors.border,borderRadius:14,padding:14,flexDirection:"row",alignItems:"center",gap:12},
 choiceSelected:{borderColor:colors.gold,backgroundColor:colors.gold+"0D"},
 choiceCopy:{flex:1,gap:3},
 choiceTitle:{color:colors.textPrimary,fontSize:14,fontWeight:"800"},
 choiceMeta:{color:colors.textSecondary,fontSize:12},
});
