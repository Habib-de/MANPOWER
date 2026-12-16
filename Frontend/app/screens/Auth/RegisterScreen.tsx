import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  // Alert, // COMMENT OUT THIS LINE
  View,
  Image,
  ScrollView,
  ImageBackground,        // 👈 ADD THIS
  useWindowDimensions,
  Platform, // ADD THIS
  Animated,
  Easing,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import axios from 'axios';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MobileHeader, Stagger, blurIn } from './AuthAnimations';

type RegisterScreenNavigationProp = StackNavigationProp<AuthStackParamList, 'Register'>;

import { API_BASE_URL } from '../../../utils/config';

// ADD THIS HELPER FUNCTION at the top of the file (outside component)
const baseAlert = (title: string, message: string, onOk?: () => void) => {
  if (Platform.OS === 'web') {
    // For web, use browser's alert/confirm
    window.alert(`${title}\n${message}`);
    if (onOk) onOk();
  } else {
    // For native, use React Native's Alert
    const Alert = require('react-native').Alert;
    Alert.alert(title, message, [
      { text: 'OK', onPress: onOk }
    ]);
  }
};

const GREEN = '#4CAF50';
const PANEL = '#E3F6E5';
const USE_NATIVE = Platform.OS !== 'web';
const EASE = Easing.bezier(0.65, 0.05, 0.25, 1);
const webNoOutline: any = Platform.OS === 'web' ? { outlineStyle: 'none', outlineWidth: 0 } : {};

function Bubble({ style, delay = 0 }: { style: any; delay?: number }) {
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
        styles.bubble,
        style,
        {
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) },
          ],
        },
      ]}
    />
  );
}

// One reusable input: label + icon on the left + optional element on the right (eye)
function Field({ label, icon, right, ...rest }: any) {
  const [focused, setFocused] = useState(false);
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.fieldWrap}>
        <TextInput
          {...rest}
          placeholderTextColor="#9CA3AF"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.field, right && { paddingRight: 40 }, focused && styles.fieldFocused, webNoOutline]}
        />
        <View style={styles.iconLeft} pointerEvents="none">
          <Ionicons name={icon} size={16} color={focused ? GREEN : '#9CA3AF'} />
        </View>
        {right}
      </View>
    </>
  );
}

function RegisterScreen() {
  const navigation = useNavigation<RegisterScreenNavigationProp>();
  const [role, setRole] = useState<'GroupAdmin' | 'Member'>('Member');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState(1);                          // 👈 ADD
  const [confirmPassword, setConfirmPassword] = useState('');   // 👈 ADD
  const [showPassword, setShowPassword] = useState(false);      // 👈 ADD
  const [groupName, setGroupName] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [availableGroups, setAvailableGroups] = useState<any[]>([]);
    const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

    const [cardW, setCardW] = useState(640);
    const [cardH, setCardH] = useState(640);
  const sweep = useRef(new Animated.Value(0)).current;   // 0 = panel on its side, 1 = covers the card
  const content = useRef(new Animated.Value(0)).current; // 0 = hidden, 1 = visible
  const shake = useRef(new Animated.Value(0)).current;

    const stepFade = useRef(new Animated.Value(1)).current;
  const stepSlide = useRef(new Animated.Value(0)).current;
  const isChanging = useRef(false); // blocks fast double clicks

  const changeStep = (newStep: number) => {
    if (isChanging.current) return;
    isChanging.current = true;
    const direction = newStep > step ? 1 : -1; // 1 = Next, -1 = Back

    // 1. old step slides out
    Animated.parallel([
      Animated.timing(stepFade, { toValue: 0, duration: 150, useNativeDriver: USE_NATIVE }),
      Animated.timing(stepSlide, { toValue: -30 * direction, duration: 150, useNativeDriver: USE_NATIVE }),
    ]).start(() => {
      // 2. switch step while it's invisible
      setStep(newStep);
      stepSlide.setValue(30 * direction);

      // 3. new step slides in
      Animated.parallel([
        Animated.timing(stepFade, { toValue: 1, duration: 250, useNativeDriver: USE_NATIVE }),
        Animated.timing(stepSlide, { toValue: 0, duration: 250, easing: EASE, useNativeDriver: USE_NATIVE }),
      ]).start(() => { isChanging.current = false; });
    });
  };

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

  // Runs each time this screen is shown (coming from Login plays the "enter" sweep)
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

  const goToLogin = () => {
    Animated.parallel([
      Animated.timing(sweep, { toValue: 1, duration: 500, easing: EASE, useNativeDriver: USE_NATIVE }),
      Animated.timing(content, { toValue: 0, duration: 300, useNativeDriver: USE_NATIVE }),
    ]).start(async () => {
      await AsyncStorage.setItem('authSweep', '1');
      router.replace('/(auth)');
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

  // Same name as before, so all your existing showAlert(...) calls keep working. Errors now shake the card.
  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (title !== 'Success') triggerShake();
    baseAlert(title, message, onOk);
  };

  useEffect(() => {
    if (role === 'Member') {
      axios
        .get(`${API_BASE_URL}/auth/groups`)
        .then((res) => setAvailableGroups(res.data))
        .catch((err) => {
          console.error(err);
          showAlert('Error', 'Failed to fetch groups.');
        });
    }
  }, [role]);

  const getGroupAdminId = (groupId: string) => {
    const group = availableGroups.find((g) => g.id === groupId);
    return group?.createdBy || 'unknown';
  };

    const handleNext = () => {                                    // 👈 ADD
    if (step === 1) {
      if (!firstName || !lastName || !email || !phoneNumber) {
        showAlert('Error', 'Please fill all personal fields.');
        return;
      }
      if (!/\S+@\S+\.\S+/.test(email)) {
        showAlert('Error', 'Please enter a valid email address.');
        return;
      }
      if (!/^(\+254|0)\d{9}$/.test(phoneNumber.replace(/\s|-/g, ''))) {
        showAlert('Error', 'Phone number must be a valid Kenyan format (+254XXXXXXXXX or 07XXXXXXXX).');
        return;
      }
    } else if (step === 2) {
      if (!password || !confirmPassword) {
        showAlert('Error', 'Please fill in your passwords.');
        return;
      }
      if (password.length < 8) {
        showAlert('Error', 'Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        showAlert('Error', 'Passwords do not match.');
        return;
      }
    }
        changeStep(step + 1);
  };

    const handleBack = () => changeStep(step - 1);                 // 👈 ADD

  const handleRegister = async () => {
    if (!firstName || !lastName || !email || !phoneNumber || !password) {
      showAlert('Error', 'Please fill all personal fields.');
      return;
    }

    // ✅ NEW: password must be at least 8 characters
  if (password.length < 8) {
    showAlert('Error', 'Password must be at least 8 characters long.');
    return;
  }

  // ✅ NEW: phone must be a valid Kenyan number
  if (!/^(\+254|0)\d{9}$/.test(phoneNumber.replace(/\s|-/g, ''))) {
    showAlert('Error', 'Phone number must be a valid Kenyan format (+254XXXXXXXXX or 07XXXXXXXX).');
    return;
  }

  // ✅ NEW: basic email check
  if (!/\S+@\S+\.\S+/.test(email)) {
    showAlert('Error', 'Please enter a valid email address.');
    return;
  }

    try {
      let groupId = '';
      let groupAdminId = '';

      if (role === 'GroupAdmin') {
        if (!groupName) {
          showAlert('Error', 'Group name is required for Group Admin.');
          return;
        }

        // Step 1: Register Group Admin as a member
        const adminPayload = {
          firstName,
          lastName,
          email,
          phoneNumber,
          password,
          joinDate: new Date().toISOString().slice(0, 10),
          status: 'Inactive',
          role: 'GroupAdmin',
          createdBy: email,
          modifiedBy: email,
          createdOn: new Date().toISOString(),
          modifiedOn: new Date().toISOString(),
          mansoftTenantId: 'tenant-001',
          group: null,
        };

        const memberRes = await axios.post(`${API_BASE_URL}/members`, adminPayload);
        groupAdminId = memberRes.data.id;

        // Step 2: Create the group
        const groupPayload = {
          groupName: groupName,
          description: `Group created by: Name: ${firstName} ${lastName} Email: ${email}`,
          createdBy: groupAdminId,
          modifiedBy: groupAdminId,
          creationDate: new Date().toISOString(),
          createdOn: new Date().toISOString(),
          modifiedOn: new Date().toISOString(),
          status: 'Active',
          mansoftTenantId: 'tenant-001',
          members: [],
        };

        const groupRes = await axios.post(`${API_BASE_URL}/groups`, groupPayload);
        groupId = groupRes.data.id;

        showAlert('Success', 'Group and account created successfully.', () => {
  setPassword('');
  setConfirmPassword('');
  router.replace('/(auth)');
});
return;
      }

      if (role === 'Member') {
        if (!selectedGroupId) {
          showAlert('Error', 'Please select a group.');
          return;
        }
        groupId = selectedGroupId;
        groupAdminId = getGroupAdminId(selectedGroupId);

        const memberPayload = {
          firstName,
          lastName,
          email,
          phoneNumber,
          password,
          joinDate: new Date().toISOString().slice(0, 10),
          status: 'Inactive',
          role: 'Member',
          createdBy: groupAdminId,
          modifiedBy: groupAdminId,
          createdOn: new Date().toISOString(),
          modifiedOn: new Date().toISOString(),
          mansoftTenantId: 'tenant-001',
          group: {
            id: groupId,
          },
        };

        await axios.post(`${API_BASE_URL}/members`, memberPayload);
showAlert('Success', 'Registration successful.', () => {
  setPassword('');
  setConfirmPassword('');
  router.replace('/(auth)');
});
      }
    } catch (error: any) {
      console.error('Registration error:', error);
      
      // FIXED: Extract the actual error message from the backend
      let errorMessage = 'Registration failed.';
      
      if (error.response) {
        // The request was made and the server responded with a status code
        console.log('Error response data:', error.response.data);
        console.log('Error response status:', error.response.status);
        
        // Check for duplicate email error (SQL error 1062)
        if (error.response.status === 500) {
          // Check if it's a duplicate email error
          if (error.response.data?.message?.includes('Duplicate entry') || 
              error.response.data?.message?.includes('UK_9d30a9u1qpg8eou0otgkwrp5d')) {
            errorMessage = 'This email is already registered. Please use a different email.';
          } else {
            errorMessage = error.response.data?.message || 'Server error. Please try again.';
          }
        } else if (error.response.status === 400) {
          errorMessage = error.response.data?.message || 'Invalid data. Please check your inputs.';
        } else if (error.response.status === 409) {
          errorMessage = 'Email already exists. Please use a different email.';
        } else {
          errorMessage = error.response.data?.message || `Error: ${error.response.status}`;
        }
      } else if (error.request) {
        // The request was made but no response was received
        errorMessage = 'No response from server. Check your network connection.';
      } else {
        // Something happened in setting up the request
        errorMessage = error.message || 'An unexpected error occurred.';
      }
      
      showAlert('Registration Error', errorMessage);
    }
  };

    const registerNow = async () => {
    if (role === 'GroupAdmin' && !groupName) {
      showAlert('Error', 'Group name is required for Group Admin.');
      return;
    }
    if (role === 'Member' && !selectedGroupId) {
      showAlert('Error', 'Please select a group.');
      return;
    }

    try {
      await axios.post(`${API_BASE_URL}/auth/register`, {
        firstName, lastName, email, phoneNumber, password,
        role, groupName, groupId: selectedGroupId,
      });
      showAlert('Success', 'Registration successful. Please wait for approval.', () => {
        setPassword('');
        setConfirmPassword('');
        router.replace('/(auth)');
      });
    } catch (error: any) {
      showAlert('Registration Error', error.response?.data?.message || 'Registration failed.');
    }
  };

        const steps = [
    { id: 1, label: 'Personal Info' },
    { id: 2, label: 'Security' },
    { id: 3, label: 'Account' },
  ];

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
            {/* ───────── DESKTOP: slanted grey panel on the LEFT ───────── */}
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
                            outputRange: [cardW * 0.41 - cardW * 1.5, -cardW * 0.3],
                          }),
                        },
                        { skewX: '-15deg' },
                      ],
                    },
                  ]}
                />

                <Bubble style={{ left: '8%', top: '12%', width: 64, height: 64 }} />
                <Bubble style={{ left: '28%', top: '62%', width: 40, height: 40 }} delay={1200} />
                <Bubble style={{ left: '5%', top: '72%', width: 80, height: 80 }} delay={600} />

                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.sideContent,
                    {
                      opacity: content,
                      ...blurIn(content),
                      transform: [
                        { translateX: content.interpolate({ inputRange: [0, 1], outputRange: [-32, 0] }) },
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
                  <Text style={styles.sideTitle}>Welcome aboard!</Text>
                  <Text style={styles.sideText}>
                    Create your account and join your group in three quick steps.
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
                    { translateX: content.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) },
                  ],
                },
              ]}
            >
              <TouchableOpacity style={styles.backLink} onPress={goToLogin}>
                <Ionicons name="chevron-back" size={16} color="#6B7280" />
                <Text style={styles.backLinkText}>Back to sign in</Text>
              </TouchableOpacity>

              <Text style={styles.heading}>Create account</Text>

              {/* STEP INDICATOR */}
              <View style={styles.stepRow}>
                {steps.map((s, i) => (
                  <React.Fragment key={s.id}>
                    <View style={styles.stepItem}>
                      <View
                        style={[
                          styles.stepCircle,
                          step === s.id && styles.stepCircleCurrent,
                          step > s.id && styles.stepCircleDone,
                        ]}
                      >
                        {step > s.id ? (
                          <Ionicons name="checkmark" size={14} color="#fff" />
                        ) : (
                          <Text style={[styles.stepNum, step >= s.id && { color: '#fff' }]}>{s.id}</Text>
                        )}
                      </View>
                      <Text style={[styles.stepLabel, step === s.id && { color: GREEN }]}>{s.label}</Text>
                    </View>
                    {i < steps.length - 1 && (
                      <View style={[styles.stepLine, step > s.id && { backgroundColor: GREEN }]} />
                    )}
                  </React.Fragment>
                ))}
              </View>
              
              <Animated.View style={{ opacity: stepFade, transform: [{ translateX: stepSlide }] }}>
             
             <Stagger>
              <Text style={styles.stepTitle}>
                Step {step} of 3: {steps[step - 1].label}
              </Text>

              {/* STEP 1: PERSONAL INFO */}
              {step === 1 && (
                <>
                  <Field label="First Name" icon="person-outline" placeholder="Enter your first name" value={firstName} onChangeText={setFirstName} />
                  <Field label="Last Name" icon="person-outline" placeholder="Enter your last name" value={lastName} onChangeText={setLastName} />
                  <Field label="Email Address" icon="mail-outline" placeholder="Enter your email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
                  <Field label="Phone Number" icon="call-outline" placeholder="07XXXXXXXX or +254XXXXXXXXX" value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" />

                  <TouchableOpacity style={styles.button} onPress={handleNext}>
                    <Text style={styles.buttonText}>Next Step</Text>
                    <Ionicons name="chevron-forward" size={16} color="#fff" />
                  </TouchableOpacity>
                </>
              )}

              {/* STEP 2: SECURITY */}
              {step === 2 && (
                <>
                  <Field
                    label="Password"
                    icon="lock-closed-outline"
                    placeholder="At least 8 characters"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    right={
                      <TouchableOpacity
                        onPress={() => setShowPassword((p) => !p)}
                        style={styles.eyeButton}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color="#9CA3AF" />
                      </TouchableOpacity>
                    }
                  />
                  <Field
                    label="Confirm Password"
                    icon="shield-checkmark-outline"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                  />

                  <View style={styles.rowButtons}>
                    <TouchableOpacity style={styles.backButton} onPress={handleBack}>
                      <Text style={styles.backButtonText}>Back</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.nextButton} onPress={handleNext}>
                      <Text style={styles.buttonText}>Next Step</Text>
                      <Ionicons name="chevron-forward" size={16} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* STEP 3: ROLE & GROUP */}
              {step === 3 && (
                <>
                  <Text style={styles.label}>Register as</Text>
                  <View style={styles.pickerWrap}>
                    <Picker selectedValue={role} onValueChange={(value) => setRole(value)} style={[styles.picker, webNoOutline]}>
                      <Picker.Item label="Member" value="Member" />
                      <Picker.Item label="Group Admin" value="GroupAdmin" />
                    </Picker>
                  </View>

                  {role === 'GroupAdmin' && (
                    <Field label="New Group Name" icon="people-outline" placeholder="Enter your group name" value={groupName} onChangeText={setGroupName} />
                  )}

                  {role === 'Member' && (
                    <>
                      <Text style={styles.label}>Group</Text>
                      <View style={styles.pickerWrap}>
                        <Picker selectedValue={selectedGroupId} onValueChange={(value) => setSelectedGroupId(value)} style={[styles.picker, webNoOutline]}>
                          <Picker.Item label="Select a Group" value="" />
                          {availableGroups.map((group) => (
                            <Picker.Item key={group.id} label={group.groupName} value={group.id} />
                          ))}
                        </Picker>
                      </View>
                    </>
                  )}

                  <View style={styles.rowButtons}>
                    <TouchableOpacity style={styles.backButton} onPress={handleBack}>
                      <Text style={styles.backButtonText}>Back</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.nextButton} onPress={registerNow}>
                      <Text style={styles.buttonText}>Register</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
               </Stagger>
            </Animated.View>
            </Animated.View>
            

        
          </Animated.View>
        </ScrollView>
      </SafeAreaView>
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
  cardDesktop: { flexDirection: 'row', justifyContent: 'flex-end', minHeight: 500 },

  // desktop grey side (LEFT)
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: PANEL },
  bubble: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.7)' },
  sideContent: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '36%', justifyContent: 'center', padding: 24 },
  sideLogoBox: { position: 'absolute', top: 32, left: 0, right: 0, alignItems: 'center' },
  sideLogo: { width: 110, height: 110 },
  sideTag: { marginTop: 2, fontSize: 11, fontWeight: '700', letterSpacing: 1, color: '#6B7280' },
  sideIcon: {
    alignSelf: 'flex-start',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  sideTitle: { fontSize: 24, fontWeight: '900', color: '#1F2937' },
  sideText: { marginTop: 6, fontSize: 12, fontWeight: '600', lineHeight: 18, color: '#6B7280' },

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
  formColDesktop: { width: '54%', justifyContent: 'center' },
  backLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginBottom: 6 },
  backLinkText: { fontSize: 12, fontWeight: '700', color: '#6B7280' },
  heading: { fontSize: 20, fontWeight: '900', color: '#1F2937', marginBottom: 12 },

  // step indicator
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  stepItem: { alignItems: 'center' },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleCurrent: { backgroundColor: GREEN, borderWidth: 3, borderColor: '#BBF7D0' },
  stepCircleDone: { backgroundColor: GREEN },
  stepNum: { fontSize: 11, fontWeight: '700', color: '#6B7280' },
  stepLabel: { marginTop: 2, fontSize: 9, fontWeight: '600', color: '#9CA3AF' },
  stepLine: { flex: 1, height: 2, marginTop: 13, marginHorizontal: 4, backgroundColor: '#E5E7EB' },
  stepTitle: { textAlign: 'center', fontSize: 12, fontWeight: '700', color: '#6B7280', marginBottom: 12 },

  // inputs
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

  pickerWrap: {
    height: 44,
    borderWidth: 2,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    backgroundColor: '#F9FAFB',
    marginBottom: 12,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  picker: { width: '100%', height: 44, borderWidth: 0, backgroundColor: 'transparent' },

  // buttons
  button: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: GREEN,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  buttonText: { color: 'white', fontSize: 14, fontWeight: '800' },
  rowButtons: { flexDirection: 'row', gap: 10, marginTop: 4 },
  backButton: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: { color: '#4B5563', fontSize: 14, fontWeight: '800' },
  nextButton: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    height: 44,
    borderRadius: 999,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: GREEN,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});

export default RegisterScreen;