import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";
type IconName=ComponentProps<typeof Ionicons>["name"];
export function AccountHeader({title,icon,onBack}:{title:string;icon:IconName;onBack:()=>void}){
 const colors=useHomeColors(); const styles=createStyles(colors);
 return <View style={styles.row}><Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={styles.back}><Ionicons name="chevron-back" size={21} color={colors.textPrimary}/></Pressable><View style={styles.copy}><Text style={styles.eyebrow}>ACCOUNT</Text><Text style={styles.title}>{title}</Text></View><View style={styles.icon}><Ionicons name={icon} size={22} color={colors.gold}/></View></View>;
}
const createStyles=(colors:HomeColors)=>StyleSheet.create({row:{flexDirection:"row",alignItems:"center",gap:12},back:{width:40,height:40,borderRadius:20,alignItems:"center",justifyContent:"center",backgroundColor:colors.surfaceRaised,borderWidth:1,borderColor:colors.border},copy:{flex:1,gap:2},eyebrow:{color:colors.gold,fontSize:10,fontWeight:"800",letterSpacing:1.5},title:{color:colors.textPrimary,fontSize:18,fontWeight:"800"},icon:{width:40,height:40,borderRadius:14,alignItems:"center",justifyContent:"center",backgroundColor:colors.gold+"1A"}});
