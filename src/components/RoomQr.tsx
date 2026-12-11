import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import makeQr from 'qrcode-generator';

interface RoomQrProps {
  value: string;
  /** Lado do quadrado branco, em pixels (inclui a margem branca em volta). */
  size?: number;
}

const QUIET_ZONE_CELLS = 2;

/** Desenha um QR code só com Views (sem biblioteca de SVG), juntando células escuras vizinhas. */
export const RoomQr = memo(function RoomQr({ value, size = 220 }: RoomQrProps) {
  const { count, runs } = useMemo(() => {
    const qr = makeQr(0, 'M');
    qr.addData(value);
    qr.make();
    const total = qr.getModuleCount();
    const rows: { start: number; length: number }[][] = [];
    for (let r = 0; r < total; r++) {
      const row: { start: number; length: number }[] = [];
      let c = 0;
      while (c < total) {
        if (qr.isDark(r, c)) {
          const start = c;
          while (c < total && qr.isDark(r, c)) c++;
          row.push({ start, length: c - start });
        } else {
          c++;
        }
      }
      rows.push(row);
    }
    return { count: total, runs: rows };
  }, [value]);

  const cell = Math.floor(size / (count + QUIET_ZONE_CELLS * 2));
  const side = cell * (count + QUIET_ZONE_CELLS * 2);
  const margin = cell * QUIET_ZONE_CELLS;

  return (
    <View
      accessible
      accessibilityLabel="QR code da sala"
      style={[styles.box, { width: side, height: side }]}
    >
      {runs.map((row, r) =>
        row.map((run) => (
          <View
            key={`${r}-${run.start}`}
            style={[
              styles.dark,
              {
                left: margin + run.start * cell,
                top: margin + r * cell,
                width: run.length * cell,
                height: cell,
              },
            ]}
          />
        ))
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    alignSelf: 'center',
  },
  dark: {
    position: 'absolute',
    backgroundColor: '#000000',
  },
});
