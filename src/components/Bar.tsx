import React, { useRef } from 'react';
import { View, StyleSheet, PanResponder } from 'react-native';
import { useTheme } from '../hooks/useTheme';

interface BarProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  color?: string;
}

export function Bar({ value, min, max, step = 1, onChange, disabled, color }: BarProps) {
  const ui = useTheme();
  const widthRef = useRef(0);
  const pan = useRef({ value, min, max, step, onChange, disabled });
  pan.current = { value, min, max, step, onChange, disabled };

  const resp = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !pan.current.disabled,
      onMoveShouldSetPanResponder: () => !pan.current.disabled,
      onPanResponderGrant: (e) => handle(e),
      onPanResponderMove: (e) => handle(e),
    })
  ).current;

  function handle(e: any) {
    const p = pan.current;
    if (p.disabled || !widthRef.current) return;
    const x = Math.min(Math.max(e.nativeEvent.locationX, 0), widthRef.current);
    let v = p.min + (x / widthRef.current) * (p.max - p.min);
    v = Math.round(v / p.step) * p.step;
    v = Math.min(p.max, Math.max(p.min, v));
    v = Math.round(v * 10) / 10;
    if (v !== p.value) p.onChange(v);
  }

  const pct = ((value - min) / (max - min)) * 100;

  return (
    <View
      {...resp}
      onLayout={(e) => {
        widthRef.current = e.nativeEvent.layout.width;
      }}
      style={[
        styles.track,
        { backgroundColor: ui.g.chip },
        disabled && styles.disabled,
      ]}
    >
      <View
        style={[
          styles.fill,
          { backgroundColor: color || ui.a.mid, width: `${pct}%` },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    marginVertical: 8,
  },
  fill: {
    height: 32,
    borderRadius: 16,
  },
  disabled: {
    opacity: 0.4,
  },
});
