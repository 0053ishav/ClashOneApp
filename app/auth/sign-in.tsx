import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AuthScreenShell, AuthTextField, PrimaryButton, SocialButton, StatusBanner } from "@/components/auth/AuthPrimitives";
import { useAuthStore } from "@/stores/authStore";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";

export default function SignInScreen(){
 const router=useRouter(); const params=useLocalSearchParams<{postOnboarding?:string}>(); const colors=useHomeColors(); const styles=createStyles(colors);
 const signInWithEmail=useAuthStore(s=>s.signInWithEmail); const signInWithGoogle=useAuthStore(s=>s.signInWithGoogle); const error=useAuthStore(s=>s.error); const isLoading=useAuthStore(s=>s.isLoading); const clearError=useAuthStore(s=>s.clearError);
 const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
 const submit=async()=>{clearError();await signInWithEmail(email.trim(),password).catch(()=>undefined);};
 const social=async()=>{clearError();await signInWithGoogle().catch(()=>undefined);};
 return <AuthScreenShell title="Sign in" introTitle="Welcome back." description="Sign in to restore your villages and keep upgrades synced." icon="person-circle-outline" onBack={()=>router.back()}>
   <View style={styles.form}>
    <SocialButton onPress={()=>void social()} disabled={isLoading}/>
    <View style={styles.divider}><View style={styles.line}/><Text style={styles.or}>OR</Text><View style={styles.line}/></View>
    <AuthTextField label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" returnKeyType="next"/>
    <AuthTextField label="Password" value={password} onChangeText={setPassword} placeholder="Your password" secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="done" onSubmitEditing={()=>void submit()}/>
    <Pressable accessibilityRole="link" accessibilityLabel="Forgot password" onPress={()=>router.push({pathname:"/auth/forgot-password",params:email.trim()?{email:email.trim()}:undefined})} style={styles.forgot}><Text style={styles.link}>Forgot password?</Text></Pressable>
    {error?<StatusBanner message={error}/>:null}
    <PrimaryButton label="Sign in" loading={isLoading} disabled={!email.trim()||!password} onPress={()=>void submit()}/>
    {params.postOnboarding==="1"?<Pressable accessibilityRole="button" accessibilityLabel="Skip sign in for now" onPress={()=>router.replace("/add-account")} style={styles.skip}><Text style={styles.mutedLink}>Skip for now</Text></Pressable>:null}
    <View style={styles.footerRow}><Text style={styles.footer}>New here?</Text><Pressable accessibilityRole="link" accessibilityLabel="Create account" onPress={()=>router.push("/auth/sign-up")}><Text style={styles.link}>Create account</Text></Pressable></View>
    <Text style={styles.disclaimer}>Clash One is an independent companion app and is not affiliated with Supercell.</Text>
   </View>
 </AuthScreenShell>;
}
const createStyles=(colors:HomeColors)=>StyleSheet.create({form:{gap:14},divider:{flexDirection:"row",alignItems:"center",gap:12,marginVertical:2},line:{flex:1,height:StyleSheet.hairlineWidth,backgroundColor:colors.border},or:{color:colors.textMuted,fontSize:11,fontWeight:"800",letterSpacing:1},forgot:{alignSelf:"flex-end",minHeight:40,justifyContent:"center",paddingHorizontal:4},link:{color:colors.gold,fontSize:13,fontWeight:"800"},skip:{minHeight:44,alignItems:"center",justifyContent:"center"},mutedLink:{color:colors.textSecondary,fontWeight:"700",fontSize:13},footerRow:{flexDirection:"row",justifyContent:"center",alignItems:"center",gap:6,marginTop:4},footer:{color:colors.textSecondary,fontSize:13},disclaimer:{color:colors.textMuted,fontSize:10,lineHeight:15,textAlign:"center",marginTop:8}});
