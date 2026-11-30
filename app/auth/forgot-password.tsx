import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AuthScreenShell, AuthTextField, PrimaryButton, StatusBanner } from "@/components/auth/AuthPrimitives";
import { useAuthStore } from "@/stores/authStore";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";

export default function ForgotPasswordScreen(){
 const router=useRouter();const params=useLocalSearchParams<{email?:string}>();const colors=useHomeColors();const styles=createStyles(colors);
 const send=useAuthStore(s=>s.sendPasswordReset);const error=useAuthStore(s=>s.error);const loading=useAuthStore(s=>s.isLoading);const clearError=useAuthStore(s=>s.clearError);
 const [email,setEmail]=useState(params.email??"");const [sent,setSent]=useState(false);
 const submit=async()=>{clearError();try{await send(email.trim());setSent(true);}catch{}};
 return <AuthScreenShell title="Reset password" introTitle={sent?"Check your inbox.":"Forgot your password?"} description="Enter the email address linked to your account." icon="mail-outline" onBack={()=>router.back()}>
  {sent?<View style={styles.success}><View style={styles.icon}><Ionicons name="mail-outline" size={30} color={colors.success}/></View><Text style={styles.copy}>If an account matches that email, you’ll receive a password reset link shortly.</Text><PrimaryButton label="Back to sign in" onPress={()=>router.replace("/auth/sign-in")}/></View>
  :<View style={styles.form}><AuthTextField label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" textContentType="emailAddress"/>{error?<StatusBanner message={error}/>:null}<PrimaryButton label="Send reset link" loading={loading} disabled={!email.trim()} onPress={()=>void submit()}/><Pressable accessibilityRole="link" accessibilityLabel="Back to sign in" onPress={()=>router.replace("/auth/sign-in")} style={styles.back}><Text style={styles.link}>Back to sign in</Text></Pressable></View>}
 </AuthScreenShell>;
}
const createStyles=(colors:HomeColors)=>StyleSheet.create({form:{gap:16},success:{gap:18,alignItems:"stretch"},icon:{width:64,height:64,borderRadius:22,alignItems:"center",justifyContent:"center",alignSelf:"center",backgroundColor:colors.success+"18"},copy:{color:colors.textSecondary,fontSize:14,lineHeight:21,textAlign:"center"},back:{minHeight:44,alignItems:"center",justifyContent:"center"},link:{color:colors.gold,fontSize:13,fontWeight:"800"}});
