import React, { useState, useContext, useRef, useEffect, useCallback } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Image,
  Modal,
  ActivityIndicator,
  ImageBackground,
  Animated,
  Easing,
  Platform,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { AuthContext } from '../../../app/_layout';
import { Ionicons } from '@expo/vector-icons';

import { API_BASE_URL as BASE_URL } from '../../../utils/config';
import { MobileHeader, Stagger, blurIn } from './AuthAnimations';

interface LoginResponse {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  status: string;
  mansoftTenantId: string;
  groupId?: string;
  phoneNumber?: string;
  joinDate?: string;
  createdBy?: string;
  modifiedBy?: string;
  createdOn?: string;
  modifiedOn?: string;
  token: string;
}

const GREEN = '#4CAF50';
const PANEL = '#E3F6E5';
const USE_NATIVE = Platform.OS !== 'web';
const EASE = Easing.bezier(0.65, 0.05, 0.25, 1);
// removes the dark focus box on web
const webNoOutline: any = Platform.OS === 'web' ? { outlineStyle: 'none', outlineWidth: 0 } : {};

function Coin({ size, style, delay = 0, icon }: {
  size: number;
  style: any;
  delay?: number;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 3000, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
        Animated.timing(v, { toValue: 0, duration: 3000, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE }),
      ])
    );
    const t = setTimeout(() => loop.start(), delay);
    return () => { clearTimeout(t); loop.stop(); };
  }, []);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.coin,
        style,
        {
          width: size,
          height: size,
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) },
            { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '10deg'] }) },
          ],
        },
      ]}
    >
      <View style={styles.coinInner}>
        {icon ? (
          <Ionicons name={icon} size={size * 0.4} color="rgba(76,175,80,0.55)" />
        ) : (
          <Text style={[styles.coinText, { fontSize: size * 0.24 }]}>KSh</Text>
        )}
      </View>
    </Animated.View>
  );
}

export default function LoginScreen() {
  const { setUserRole } = useContext(AuthContext)!;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [modalMessage, setModalMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [cardW, setCardW] = useState(640);
  const [cardH, setCardH] = useState(640);
  const [focused, setFocused] = useState<'email' | 'password' | null>(null);
  const sweep = useRef(new Animated.Value(0)).current;   // 0 = panel on its side, 1 = covers the card
  const content = useRef(new Animated.Value(0)).current; // 0 = hidden, 1 = visible
  const shake = useRef(new Animated.Value(0)).current;

  // Web only: stops Chrome's light-blue autofill colour
  useEffect(() => {
    const doc = (globalThis as any).document;
    if (Platform.OS !== 'web' || !doc) return;
    const s = doc.createElement('style');
    s.innerHTML =
      'input:-webkit-autofill{-webkit-box-shadow:0 0 0 40px #fff inset;-webkit-text-fill-color:#1f2937;border-radius:8px;}';
    doc.head.appendChild(s);
    return () => { doc.head.removeChild(s); };
  }, []);

  // Runs every time this screen is shown (first load, or coming back from Register)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const flag = await AsyncStorage.getItem('authSweep');
        if (!alive) return;
        if (flag === '1') {
          await AsyncStorage.removeItem('authSweep');
          sweep.setValue(1);
          content.setValue(0);
          Animated.parallel([
            Animated.timing(sweep, { toValue: 0, duration: 600, easing: EASE, useNativeDriver: USE_NATIVE }),
            Animated.timing(content, { toValue: 1, duration: 500, delay: 350, useNativeDriver: USE_NATIVE }),
          ]).start();
        } else {
          sweep.setValue(0);
          Animated.timing(content, { toValue: 1, duration: 300, useNativeDriver: USE_NATIVE }).start();
        }
      })();
      return () => { alive = false; };
    }, [])
  );

  const goToRegister = () => {
    Animated.parallel([
      Animated.timing(sweep, { toValue: 1, duration: 500, easing: EASE, useNativeDriver: USE_NATIVE }),
      Animated.timing(content, { toValue: 0, duration: 300, useNativeDriver: USE_NATIVE }),
    ]).start(async () => {
      await AsyncStorage.setItem('authSweep', '1');
      router.push('/register');
    });
  };

  const triggerShake = () => {
    shake.setValue(0);
    Animated.sequence(
      [-8, 7, -5, 3, 0].map((v) =>
        Animated.timing(shake, { toValue: v, duration: 80, useNativeDriver: USE_NATIVE })
      )
    ).start();
  };

  const showModal = (msg: string) => {
    setModalMessage(msg);
    setModalVisible(true);
    triggerShake();
  };

  const handleLogin = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      if (response.ok) {
        const data: LoginResponse = await response.json();
        console.log('Login successful!', data);

        // --- FIXED: Check user status BEFORE storing data or navigating ---
if (data.status === 'Inactive' || data.status === 'Terminated') {
  console.log('Inactive user detected, showing alert...', data.role);

  let msg: string;

  if (data.role === 'GroupAdmin') {
    msg =
      'Your group admin account is awaiting approval by the system administrator. Please contact the system administrator for assistance.';
  } else if (data.role === 'Member') {
    msg =
      'Your account is awaiting approval by the group administrator. Please contact your group admin for assistance.';
  } else {
    // SuperAdmin or any other role — neutral fallback
    msg =
      'Your account is awaiting approval. Please contact the system administrator for assistance.';
  }

  showModal(msg);

  // Do NOT store any user data
  // Do NOT navigate
  setLoading(false);
  return; // Stop here
}
// --- End of fix ---

        // If status is NOT 'Inactive', proceed to store data and navigate
        await AsyncStorage.setItem('token', data.token);
        await AsyncStorage.setItem('userToken', data.id);
        await AsyncStorage.setItem('userId', data.id);
        await AsyncStorage.setItem('userEmail', data.email);
        await AsyncStorage.setItem('userFirstName', data.firstName);
        await AsyncStorage.setItem('userLastName', data.lastName);
        await AsyncStorage.setItem('userRole', data.role);
        await AsyncStorage.setItem('userStatus', data.status);
        await AsyncStorage.setItem('userTenantId', data.mansoftTenantId);

        if (data.groupId) {
          await AsyncStorage.setItem('userGroupId', data.groupId);
        } else {
          await AsyncStorage.removeItem('userGroupId');
        }
        if (data.phoneNumber) {
          await AsyncStorage.setItem('userPhoneNumber', data.phoneNumber);
        } else {
          await AsyncStorage.removeItem('userPhoneNumber');
        }
        if (data.joinDate) {
          await AsyncStorage.setItem('userJoinDate', data.joinDate);
        } else {
          await AsyncStorage.removeItem('userJoinDate');
        }
        if (data.createdBy) {
          await AsyncStorage.setItem('userCreatedBy', data.createdBy);
        } else {
          await AsyncStorage.removeItem('userCreatedBy');
        }
        if (data.modifiedBy) {
          await AsyncStorage.setItem('userModifiedBy', data.modifiedBy);
        } else {
          await AsyncStorage.removeItem('userModifiedBy');
        }
        if (data.createdOn) {
          await AsyncStorage.setItem('userCreatedOn', data.createdOn);
        } else {
          await AsyncStorage.removeItem('userCreatedOn');
        }
        if (data.modifiedOn) {
          await AsyncStorage.setItem('userModifiedOn', data.modifiedOn);
        } else {
          await AsyncStorage.removeItem('userModifiedOn');
        }

        // Navigate based on role
        await AsyncStorage.removeItem('userViewMode');

        // Tell the root layout who is logged in; it redirects automatically
        setUserRole(data.role as 'Member' | 'SuperAdmin' | 'GroupAdmin');
        
      } else {
        const errorText = await response.text();
        console.error('Login failed:', response.status, errorText);
        let errorMessage = 'Login failed. Please check your credentials and try again.';

        if (response.status === 404) {
          errorMessage = 'User not found. Please check your email.';
        } else if (response.status === 401) {
          errorMessage = 'Invalid email or password.';
        } else {
          try {
            const errorJson = JSON.parse(errorText);
            errorMessage = errorJson.message || errorMessage;
          } catch (e) {
            errorMessage = `Server error: ${response.status} - ${errorText || 'Unknown error'}`;
          }
        }
        showModal(errorMessage);
      }
    } catch (error) {
      console.error('Network error during login:', error);
      showModal('Could not connect to the server. Please check your network connection.');
    } finally {
      setLoading(false);
    }
  };

    return (
    <ImageBackground
      source={isDesktop ? require('../../../assets/images/m.jpg') : undefined}
      style={{ flex: 1, backgroundColor: '#F1F8E9' }}
      resizeMode="cover"
    >
      {isDesktop && <View style={styles.darkOverlay} pointerEvents="none" />}

      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Animated.View
            onLayout={(e) => { setCardW(e.nativeEvent.layout.width); setCardH(e.nativeEvent.layout.height); }}
            style={[styles.card, isDesktop && styles.cardDesktop, { transform: [{ translateX: shake }] }]}
          >
            {/* ───────── DESKTOP: slanted grey panel on the right ───────── */}
            {isDesktop && (
              <>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.panel,
                    {
                      width: cardW * 1.5,
                      transform: [
                        {
                          translateX: sweep.interpolate({
                            inputRange: [0, 1],
                            outputRange: [cardW * 0.59, -110],
                          }),
                        },
                        { skewX: '15deg' },
                      ],
                    },
                  ]}
                />

                {/* <Coin size={60} style={{ right: '8%', top: '12%' }} /> */}
                <Coin size={40} style={{ right: '30%', top: '62%' }} delay={1200} />
                <Coin size={72} style={{ right: '6%', top: '72%' }} delay={600} icon="people" />

                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.sideContent,
                    {
                      opacity: content,
                      ...blurIn(content),
                      transform: [
                        { translateX: content.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) },
                      ],
                    },
                  ]}
                >
                  <View style={styles.sideLogoBox}>
                    <Image
                      source={require('../../../assets/images/logo.png')}
                      style={styles.sideLogo}
                      resizeMode="contain"
                    />
                    <Text style={styles.sideTag}>MANPOWER</Text>
                  </View>

                  <View style={styles.sideIcon}>
                    <Ionicons name="people" size={18} color={GREEN} />
                  </View>
                  <Text style={styles.sideTitle}>Welcome back!</Text>
                  <Text style={styles.sideText}>
                    Sign in to manage your group, members and contributions.
                  </Text>
                </Animated.View>
              </>
            )}

            {!isDesktop && <MobileHeader sweep={sweep} cardH={cardH} />}

            {/* ───────── FORM ───────── */}
            <Animated.View
              style={[
                styles.formCol,
                isDesktop && styles.formColDesktop,
                {
                  opacity: content,
                  ...blurIn(content),
                  transform: [
                    { translateX: content.interpolate({ inputRange: [0, 1], outputRange: [-32, 0] }) },
                  ],
                },
              ]}
            >
              <Stagger>
              <Text style={styles.subtitle}>Sign in to your account</Text>

              <Text style={styles.label}>Email Address</Text>
              <View style={styles.fieldWrap}>
                <TextInput
                  style={[styles.field, focused === 'email' && styles.fieldFocused, webNoOutline]}
                  placeholder="Enter your email"
                  placeholderTextColor="#9CA3AF"
                  onChangeText={setEmail}
                  value={email}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  onFocus={() => setFocused('email')}
                  onBlur={() => setFocused(null)}
                />
                <View style={styles.iconLeft} pointerEvents="none">
                  <Ionicons name="mail-outline" size={16} color={focused === 'email' ? GREEN : '#9CA3AF'} />
                </View>
              </View>

              <Text style={styles.label}>Password</Text>
              <View style={styles.fieldWrap}>
                <TextInput
                  style={[
                    styles.field,
                    { paddingRight: 40 },
                    focused === 'password' && styles.fieldFocused,
                    webNoOutline,
                  ]}
                  placeholder="Enter your password"
                  placeholderTextColor="#9CA3AF"
                  secureTextEntry={!showPassword}
                  onChangeText={setPassword}
                  value={password}
                  autoCapitalize="none"
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                  onSubmitEditing={handleLogin}
                />
                <View style={styles.iconLeft} pointerEvents="none">
                  <Ionicons name="lock-closed-outline" size={16} color={focused === 'password' ? GREEN : '#9CA3AF'} />
                </View>
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color="#9CA3AF" />
                </TouchableOpacity>
              </View>

              <View style={styles.forgotRow}>
                <TouchableOpacity onPress={() => router.push('/forgotpassword')}>
                  <Text style={styles.forgot}>Forgot Password?</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={[styles.button, loading && { opacity: 0.6 }]} onPress={handleLogin} disabled={loading}>
                {loading ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>Sign In</Text>}
              </TouchableOpacity>

              <View style={styles.bottomRow}>
                <Text style={styles.bottomText}>Don't have an account? </Text>
                <TouchableOpacity onPress={goToRegister}>
                  <Text style={styles.createLink}>Create Account</Text>
                </TouchableOpacity>
              </View>
              </Stagger>
            </Animated.View>

            
          </Animated.View>

          {/* <View style={styles.footer}>
            <Text style={styles.footerText}>
              Powered by: <Text style={styles.footerBrand}>MANSOFT</Text>
            </Text>
            <Text style={styles.footerSub}>Infinite Possibilities</Text>
          </View> */}
        </ScrollView>
      </SafeAreaView>

      {/* Single modal for ALL messages */}
      <Modal
        transparent
        visible={modalVisible}
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalText}>{modalMessage}</Text>
            <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.modalButton}>
              <Text style={{ color: 'white' }}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  darkOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },

  card: {
    width: '100%',
    maxWidth: 640,
    backgroundColor: '#fff',
    borderRadius: 24,
    overflow: 'hidden',
    elevation: 6,
    shadowColor: '#94A3B8',
    shadowOpacity: 0.25,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 8 },
  },
  cardDesktop: { flexDirection: 'row', minHeight: 500 },

  // desktop grey side
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: PANEL },
  coin: {
  position: 'absolute',
  borderRadius: 999,
  backgroundColor: 'rgba(255,255,255,0.7)',
  padding: 4,
},
coinInner: {
  flex: 1,
  borderRadius: 999,
  borderWidth: 1.5,
  borderColor: 'rgba(76,175,80,0.25)',
  alignItems: 'center',
  justifyContent: 'center',
},
coinText: { fontWeight: '800', color: 'rgba(76,175,80,0.55)' },
  sideContent: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '42%', justifyContent: 'center', padding: 24 },
  sideLogoBox: { position: 'absolute', top: 32, left: 0, right: 0, alignItems: 'center' },
  sideLogo: { width: 110, height: 110 },
  sideTag: { marginTop: 2, fontSize: 11, fontWeight: '700', letterSpacing: 1, color: '#6B7280' },
  sideIcon: {
    alignSelf: 'flex-end',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  sideTitle: { fontSize: 24, fontWeight: '900', color: '#1F2937', textAlign: 'right' },
  sideText: { marginTop: 6, fontSize: 12, fontWeight: '600', lineHeight: 18, color: '#6B7280', textAlign: 'right' },

  // phone header
  mHeader: { height: 124, backgroundColor: PANEL, overflow: 'hidden' },
  mLogoRow: { height: 104, alignItems: 'center', justifyContent: 'center' },
  mLogo: { width: 150, height: 56 },
  mSlant: {
    position: 'absolute',
    left: -100,
    right: -100,
    top: 114,
    height: 40,
    backgroundColor: '#fff',
    transform: [{ rotate: '-3deg' }],
  },

  // form
  formCol: { padding: 24 },
  formColDesktop: { width: '46%', justifyContent: 'center' },
  subtitle: { fontSize: 12, color: '#6B7280', marginBottom: 14 },
  label: { fontSize: 12, fontWeight: '700', color: '#374151', marginBottom: 4 },
  fieldWrap: { marginBottom: 12, justifyContent: 'center' },
  field: {
    height: 44,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    backgroundColor: '#F9FAFB',
    paddingLeft: 36,
    paddingRight: 12,
    fontSize: 14,
    color: '#1F2937',
  },
  fieldFocused: { borderColor: GREEN, backgroundColor: '#fff' },
  iconLeft: { position: 'absolute', left: 12, top: 0, bottom: 0, justifyContent: 'center' },
  eyeButton: { position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center' },
  forgotRow: { alignItems: 'flex-end', marginBottom: 12 },
  forgot: { fontSize: 12, fontWeight: '600', color: GREEN },

  button: {
    backgroundColor: GREEN,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  buttonText: { color: 'white', fontSize: 14, fontWeight: '800' },

  bottomRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 14 },
  bottomText: { fontSize: 12, color: '#6B7280' },
  createLink: { fontSize: 12, fontWeight: '700', color: GREEN },

  // modal
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalBox: { backgroundColor: '#fff', padding: 20, borderRadius: 8, alignItems: 'center', width: '80%', maxWidth: 400 },
  modalText: { fontSize: 16, marginBottom: 10, textAlign: 'center' },
  modalButton: { backgroundColor: GREEN, padding: 10, borderRadius: 6, width: '60%', alignItems: 'center' },

  // footer
  footer: {
    marginTop: 16,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  footerText: { fontSize: 14, color: '#555' },
  footerBrand: { fontWeight: 'bold', color: GREEN },
  footerSub: { fontSize: 13, color: '#888', marginTop: 2 },
});