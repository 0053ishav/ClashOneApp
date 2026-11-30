import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { AuthScreenShell, AuthTextField, PrimaryButton, StatusBanner } from "@/components/auth/AuthPrimitives";
import { useAuthStore } from "@/stores/authStore";
import { useHomeColors } from "@/theme/useHomeColors";
import type { HomeColors } from "@/theme/home";

export default function SignUpScreen(){
 const router=useRouter();const colors=useHomeColors();const styles=useMemo(()=>createStyles(colors),[colors]);
 const createAccount=useAuthStore(s=>s.createAccount);const resend=useAuthStore(s=>s.resendVerification);const error=useAuthStore(s=>s.error);const loading=useAuthStore(s=>s.isLoading);const clearError=useAuthStore(s=>s.clearError);
 const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [accepted,setAccepted]=useState(false);const [sent,setSent]=useState(false);const [cooldown,setCooldown]=useState(0);
 const strength=password.length===0?0:password.length<8?1:password.length<12?2:3;
 useEffect(()=>{if(cooldown<=0)return;const timer=setTimeout(()=>setCooldown(v=>Math.max(0,v-1)),1000);return()=>clearTimeout(timer);},[cooldown]);
 const submit=async()=>{clearError();try{await createAccount(email.trim(),password);setSent(true);setCooldown(30);}catch { return; }};
 const resendCode=async()=>{if(cooldown>0)return;try{await resend();setCooldown(30);}catch { return; }};
 return <AuthScreenShell title="Create account" introTitle={sent?"Check your email":"Create your account."} description={sent?"We sent a verification link if this address can receive one.":"Back up your villages and keep your progress in sync."} icon="person-add-outline" onBack={()=>router.back()}>
  {sent?<View style={styles.form}><View style={styles.mailIcon}><Ionicons name="mail-outline" size={30} color={colors.gold}/></View><Text style={styles.body}>Check your inbox for a message from Clash One to verify your email address.</Text><PrimaryButton label={cooldown>0?`Resend available in ${cooldown}s`:"Resend email"} disabled={cooldown>0} onPress={()=>void resendCode()}/><Pressable accessibilityRole="button" accessibilityLabel="Use a different email" onPress={()=>{setSent(false);setPassword("");}} style={styles.centerLink}><Text style={styles.link}>Use a different email</Text></Pressable></View>
  :<View style={styles.form}>
   <AuthTextField label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" returnKeyType="next"/>
   <AuthTextField label="Password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoComplete="new-password" textContentType="newPassword" returnKeyType="done"/>
   <View style={styles.strengthWrap}><View style={styles.strengthBar}>{[1,2,3].map(i=><View key={i} style={[styles.segment,i<=strength&&styles.segmentActive]}/>)}</View><Text style={styles.strengthText}>{["Use 8+ characters","Weak password","Good password","Strong password"][strength]}</Text></View>
   <View style={styles.checkboxRow}><Pressable accessibilityRole="checkbox" accessibilityState={{checked:accepted}} accessibilityLabel="I agree to the Privacy Policy" onPress={()=>setAccepted(v=>!v)} style={styles.checkboxTouch}><View style={[styles.checkbox,accepted&&styles.checkboxChecked]}>{accepted?<Ionicons name="checkmark" size={14} color={colors.textDark}/>:null}</View></Pressable><View style={styles.policyCopy}><Text style={styles.body}>I agree to the </Text><Pressable accessibilityRole="link" accessibilityLabel="Read Privacy Policy" onPress={()=>router.push("/privacy")}><Text style={styles.link}>Privacy Policy</Text></Pressable></View></View>
   {error?<StatusBanner message={error}/>:null}
   <PrimaryButton label="Create account" loading={loading} disabled={!email.trim()||password.length<8||!accepted} onPress={()=>void submit()}/>
   <View style={styles.centerLink}><Text style={styles.body}>Already have an account? </Text><Pressable accessibilityRole="link" accessibilityLabel="Sign in" onPress={()=>router.replace("/auth/sign-in")}><Text style={styles.link}>Sign in</Text></Pressable></View><Text style={styles.disclaimer}>Clash One is an independent companion app and is not affiliated with Supercell.</Text>
  </View>}
 </AuthScreenShell>;
}
const createStyles=(colors:HomeColors)=>StyleSheet.create({form:{gap:16},strengthWrap:{gap:7},strengthBar:{flexDirection:"row",gap:6},segment:{height:5,flex:1,borderRadius:3,backgroundColor:colors.surfaceRaised},segmentActive:{backgroundColor:colors.gold},strengthText:{fontSize:11,color:colors.textSecondary},checkboxRow:{flexDirection:"row",alignItems:"center",gap:8,minHeight:48},checkboxTouch:{minWidth:48,minHeight:48,alignItems:"center",justifyContent:"center"},policyCopy:{flexDirection:"row",alignItems:"center",flexWrap:"wrap"},checkbox:{width:22,height:22,borderWidth:1,borderColor:colors.borderStrong,borderRadius:6,alignItems:"center",justifyContent:"center"},checkboxChecked:{backgroundColor:colors.gold,borderColor:colors.gold},body:{color:colors.textSecondary,fontSize:13,lineHeight:20},link:{color:colors.gold,fontWeight:"800"},centerLink:{minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center"},mailIcon:{width:64,height:64,borderRadius:22,alignItems:"center",justifyContent:"center",alignSelf:"center",backgroundColor:colors.gold+"18"},disclaimer:{color:colors.textMuted,fontSize:10,lineHeight:15,textAlign:"center"}});
