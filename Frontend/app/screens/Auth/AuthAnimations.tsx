import React, { useCallback, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';

const PANEL = '#E3F6E5'; // soft mint green
const USE_NATIVE = Platform.OS !== 'web';
const HEADER = 124;

// Text blur (web only: phones' native animation cannot blur like this)
export const blurIn = (value: Animated.Value): any =>
  Platform.OS === 'web'
    ? { filter: value.interpolate({ inputRange: [0, 1], outputRange: ['blur(4px)', 'blur(0px)'] }) }
    : {};

// Phone header: the grey panel drops over the card, and the logo bounces in
export function MobileHeader({ sweep, cardH }: { sweep: Animated.Value; cardH: number }) {
  const pop = useRef(new Animated.Value(0)).current;

  useFocusEffect(
    useCallback(() => {
      pop.setValue(0);
      const bounce = Animated.spring(pop, {
        toValue: 1,
        friction: 4,
        tension: 70,
        delay: 150,
        useNativeDriver: USE_NATIVE,
      });
      bounce.start();
      return () => bounce.stop();
    }, [])
  );

  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cover,
          {
            height: cardH,
            transform: [
              { translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [HEADER - cardH, 0] }) },
            ],
          },
        ]}
      />

      <View style={styles.logoRow}>
        <Animated.View
          style={{
            alignItems: 'center',
            opacity: pop.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [
              { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
              { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) },
            ],
          }}
        >
          <Animated.Image
            source={require('../../../assets/images/logo.png')}
            resizeMode="contain"
            style={styles.logo}
          />
          <Text style={styles.tag}>MANPOWER</Text>
        </Animated.View>
      </View>
    </>
  );
}

function RiseItem({ index, children }: { index: number; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;

  useFocusEffect(
    useCallback(() => {
      v.setValue(0);
      const rise = Animated.timing(v, {
        toValue: 1,
        duration: 450,
        delay: 150 + index * 60,
        easing: Easing.out(Easing.ease),
        useNativeDriver: USE_NATIVE,
      });
      rise.start();
      return () => rise.stop();
    }, [])
  );

  return (
    <Animated.View
      style={{
        opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

// Looks inside <>...</> so that each field gets its own turn
const flatten = (children: React.ReactNode, prefix = ''): { key: string; node: React.ReactNode }[] =>
  React.Children.toArray(children).flatMap((child: any) =>
    child.type === React.Fragment
      ? flatten(child.props.children, prefix + child.key)
      : [{ key: prefix + child.key, node: child }]
  );

// Phone only: everything inside rises one after another
export function Stagger({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  if (width >= 768) return <>{children}</>;

  return (
    <>
      {flatten(children).map((item, i) => (
        <RiseItem key={item.key} index={i}>
          {item.node}
        </RiseItem>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: PANEL },
  logoRow: { height: HEADER, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 150, height: 56 },
  tag: { marginTop: 4, fontSize: 12, fontWeight: '700', letterSpacing: 1, color: '#166534' },
});