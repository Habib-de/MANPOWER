import React, { useContext } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { Slot, usePathname, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { AuthContext } from '@/app/_layout';
import { GroupAdminDesktopNav } from '@/app/components/GroupAdminBottomNav';

export default function GroupAdminLayout() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const pathname = usePathname();
  const router = useRouter();
  const { setUserRole } = useContext(AuthContext)!;

  // "/dashboard" -> "home", otherwise the last part of the URL, e.g. "manage-groups"
  const last = pathname.split('/').filter(Boolean).pop() || 'dashboard';

  // Route filename → sidebar key (only needed where the names differ)
  const routeToKey: Record<string, string> = {
    dashboard: 'home',
    'admin-dividends': 'dividends',
    monitor: 'chat-monitoring',
    'create-campaign': 'volunteer',
    'document-management': 'documents',
    'group-admin-profile': 'profile',
  };

  const current = routeToKey[last] ?? last;

  const handleSwitchToMemberView = async () => {
    await AsyncStorage.setItem('userViewMode', 'member');
    router.replace('/(member)/dashboard');
  };

  const handleLogout = async () => {
    await AsyncStorage.multiRemove([
      'token', 'userToken', 'userId', 'userEmail', 'userFirstName', 'userLastName',
      'userRole', 'userStatus', 'userTenantId', 'userGroupId', 'userViewMode',
    ]);
    setUserRole(null);
    router.replace('/(auth)');
  };

  // Phones: each screen keeps its own header and bottom nav
  if (!isDesktop) return <Slot />;

  return (
    <View style={{ flex: 1 }}>
      {/* Full-width header */}
      <View style={s.header}>
        <View style={s.logoRow}>
          <Image source={require('@/assets/images/logo.png')} style={s.logo} />
          <Text style={s.black}>MAN</Text>
          <Text style={s.green}>POWER</Text>
        </View>

        <View style={s.icons}>
          <TouchableOpacity style={s.iconBtn} onPress={handleSwitchToMemberView}>
            <Ionicons name="people" size={24} color="#4CAF50" />
            <Text style={s.iconText}>Member View</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={() => router.push('/(groupadmin)/group-admin-profile' as any)}>
            <Ionicons name="person" size={24} color="#2196F3" />
            <Text style={s.iconText}>Profile</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={handleLogout}>
            <Ionicons name="log-out" size={24} color="#F44336" />
            <Text style={[s.iconText, { color: '#F44336' }]}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Sidebar + screen */}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <GroupAdminDesktopNav current={current as any} isDarkMode={false} />
        <View style={{ flex: 1 }}>
          <Slot />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 10, backgroundColor: '#90CAF9',
    borderBottomWidth: 1, borderBottomColor: '#64B5F6', minHeight: 60,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 35, height: 35, resizeMode: 'contain', marginRight: 8 },
  black: { fontSize: 18, fontWeight: 'bold', color: '#000' },
  green: { fontSize: 18, fontWeight: 'bold', color: '#4CAF50', marginLeft: 4 },
  icons: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: { alignItems: 'center', justifyContent: 'center', padding: 2, minWidth: 40 },
  iconText: { fontSize: 9, color: '#1565C0', marginTop: 2, fontWeight: '500' },
});