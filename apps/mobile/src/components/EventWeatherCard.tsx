import React from 'react';
import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing, useThemedStyles, type ThemeRoles, useTheme } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import type { EventWeatherResult } from '@/lib/supabase/weather';
import { ShimmerOverlay } from './ShimmerOverlay';

// The weather card, shared by the community-event and facility screens.
//
// Both screens already called the same fetchEventWeather, but each rendered
// its own widget: community a detailed card, facility a compact strip with
// only temperature, condition and wind. Same data, two designs, and only one
// of them showed feels-like, high/low, precipitation or humidity.
//
// Extracted from community/[id].tsx, which had the better of the two. Palette
// references are resolved against the theme rather than either screen's local
// alias table, so it does not depend on the file it came from.

// ─── Weather widget ────────────────────────────────────────────────────────────
// Backed by the event-weather edge function (Google Weather API). Forecasts
// only cover ~10 days out, so events further out (or in the past) render an
// "unavailable" state instead of stale/fake data.

type AvailableEventWeather = Extract<EventWeatherResult, { available: true }>;

function formatTemp(value: number | null | undefined): string {
  return value != null ? `${value}\u00B0` : '--';
}

// Which hour the headline temperature describes: "Now" when it is the current
// hour today, otherwise the forecast hour ("6 PM"). Null means the edge
// function found no hourly forecast, and the card shows the day's high instead
// — never a computed stand-in (the old high/low average read 76 on an 87/65 day).
function forecastHourLabel(w: AvailableEventWeather): string | null {
  if (!w.forecastHour) return null;
  const hour = Number(w.forecastHour.slice(0, 2));
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (w.date === today && hour === now.getHours()) return 'Now';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? 'AM' : 'PM'}`;
}

function WeatherWidget({ w, style }: { w: EventWeatherResult | 'loading' | null; style?: StyleProp<ViewStyle> }) {
  const { roles: th } = useTheme();
  const ww = useThemedStyles(wwStyles);
  if (w == null) return null;

  if (w === 'loading') {
    // F7 fix: an intentional skeleton shaped like the loaded card (icon +
    // temp block, divider, condition + pill row) instead of a bare spinner in
    // an otherwise-empty box — reserves the exact same layout so nothing
    // shifts when real data lands, and reads as "fetching weather" rather
    // than "empty."
    return (
      <View style={[ww.card, style]}>
        <View style={ww.left}>
          <View style={ww.skeletonIcon} />
          <View>
            <View style={[ww.skeletonBar, { width: 30, height: 20, marginBottom: 4 }]} />
            <View style={[ww.skeletonBar, { width: 24, height: 16 }]} />
          </View>
        </View>
        <View style={ww.divider} />
        <View style={ww.right}>
          <View style={[ww.skeletonBar, { width: '60%', height: 16, marginBottom: 8 }]} />
          <View style={[ww.skeletonBar, { width: 64, height: 20, borderRadius: shape.pill }]} />
        </View>
        <ShimmerOverlay />
      </View>
    );
  }

  if (!w.available) {
    return (
      <View style={[ww.card, ww.centered, style]}>
        <Ionicons name="cloud-offline-outline" size={20} color={th.textSecondary} />
        <Text style={ww.unavailableText}>
          {w.reason === 'out_of_range' ? 'Forecast not available yet for this date' : 'Weather unavailable'}
        </Text>
      </View>
    );
  }

  return (
    <View style={[ww.card, style]}>
      <View style={ww.left}>
        <Ionicons name={w.icon as never} size={40} color={th.accent} />
        <View>
          <Text style={ww.hiTemp}>{w.high != null ? `${w.high}°` : '—'}</Text>
          <Text style={ww.loTemp}>{w.low != null ? `${w.low}°` : '—'}</Text>
        </View>
      </View>
      <View style={ww.divider} />
      <View style={ww.right}>
        <Text style={ww.condition}>{w.condition}</Text>
        <View style={ww.statRow}>
          {w.precipChance != null && (
            <View style={ww.precipPill}>
              <Ionicons name="water" size={13} color={th.info} />
              <Text style={ww.precipPillText}>{w.precipChance}%</Text>
            </View>
          )}
          <View style={ww.windPill}>
            <Ionicons name="compass-outline" size={13} color={th.textSecondary} />
            <Text style={ww.windPillText}>{w.wind != null ? `${w.wind} mph` : '—'}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const wwStyles = (t: ThemeRoles) => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: t.border, borderRadius: shape.card, padding: spacing.lg, gap: spacing.lg, backgroundColor: t.surface, overflow: 'hidden' },
  centered: { justifyContent: 'center', gap: spacing.sm, minHeight: 60 },
  skeletonIcon: { width: 40, height: 40, borderRadius: shape.pill, backgroundColor: t.background },
  skeletonBar: { borderRadius: 4, backgroundColor: t.background },
  unavailableText: { color: t.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  left: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hiTemp: { color: t.textPrimary, fontSize: text.statNumber.size, fontWeight: '900', lineHeight: 28 },
  loTemp: { color: t.textSecondary, fontSize: text.statValueSm.size, fontWeight: '900', lineHeight: 24 },
  divider: { width: 1, height: 48, backgroundColor: t.border },
  right: { flex: 1, gap: spacing.sm },
  condition: { color: t.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  precipPill: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    backgroundColor: t.infoBg, borderRadius: shape.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
  },
  precipPillText: { color: t.info, fontSize: text.chipValue.size, fontWeight: '800' },
  windPill: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    backgroundColor: t.background, borderRadius: shape.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
  },
  windPillText: { color: t.textSecondary, fontSize: text.chipValue.size, fontWeight: '800' },
});

export function EventWeatherCard({ w, locationLabel, style }: {
  w: EventWeatherResult | 'loading' | null;
  locationLabel?: string;
  /** Outer spacing is the host screen's call, not this component's. */
  style?: StyleProp<ViewStyle>;
}) {
  const { roles: th } = useTheme();
  const dw = useThemedStyles(dwStyles);
  if (w == null || w === 'loading' || !w.available) {
    return <WeatherWidget w={w} style={style} />;
  }

  const hourLabel = forecastHourLabel(w);
  const headline = w.temp != null ? Math.round(w.temp) : w.high;
  const feels = w.feelsLike != null ? Math.round(w.feelsLike) : null;

  return (
    <View style={[dw.card, style]}>
      <View style={dw.mainRow}>
        <View style={dw.iconPanel}>
          <Ionicons name={w.icon as never} size={44} color={th.accent} />
        </View>

        <View style={dw.primary}>
          <Text style={dw.currentTemp}>{formatTemp(headline)}</Text>
          <Text style={dw.condition}>{w.condition}</Text>
          <Text style={dw.feels}>
            {w.temp != null
              ? [hourLabel === 'Now' ? 'Now' : hourLabel ? `At ${hourLabel}` : null, feels != null ? `Feels ${formatTemp(feels)}` : null].filter(Boolean).join(' · ')
              : 'Daytime high'}
          </Text>
        </View>

        <View style={dw.details}>
          {locationLabel ? (
            <View style={dw.locationRow}>
              <Ionicons name="location" size={14} color={th.success} />
              <Text style={dw.locationText}>{locationLabel}</Text>
            </View>
          ) : null}
          <Text style={dw.highLow} numberOfLines={1}>H:{formatTemp(w.high)} L:{formatTemp(w.low)}</Text>
          {w.precipChance != null && (
            <View style={dw.metricRow}>
              <Ionicons name="water" size={14} color={th.textSecondary} />
              <Text style={dw.metricText}>{w.precipChance}%</Text>
            </View>
          )}
        </View>
      </View>

      <View style={dw.metricGrid}>
        {w.humidity != null && (
          <View style={dw.metricPill}>
            <Ionicons name="water-outline" size={11} color={th.accent} />
            <Text style={dw.metricPillText}>{w.humidity}% humidity</Text>
          </View>
        )}
        {w.wind != null && (
          <View style={dw.metricPill}>
            <Ionicons name="compass-outline" size={11} color={th.accent} />
            <Text style={dw.metricPillText}>{w.windDirection ? `${w.windDirection} ` : ''}{w.wind} mph wind</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const dwStyles = (t: ThemeRoles) => StyleSheet.create({
  card: { borderWidth: 1, borderColor: t.border, borderRadius: shape.card, paddingVertical: spacing.md, paddingHorizontal: spacing.md, gap: spacing.sm, backgroundColor: t.surface },
  mainRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconPanel: { width: 50, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  primary: { flex: 1.15, minWidth: 0 },
  currentTemp: { color: t.textPrimary, fontSize: 31, fontWeight: '900', lineHeight: 34 },
  condition: { color: t.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', lineHeight: 17 },
  feels: { color: t.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 15, marginTop: 2 },
  details: { flex: 0.9, alignItems: 'flex-end', gap: spacing.xs, minWidth: 0 },
  locationRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'flex-end', gap: spacing.xs, maxWidth: '100%' },
  locationText: { color: t.textPrimary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing, lineHeight: 14, flexShrink: 1, textAlign: 'right' },
  highLow: { color: t.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 14 },
  metricRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  metricText: { color: t.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 14 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  metricPill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: t.accentBg, borderColor: t.accentBorder, borderWidth: 1, borderRadius: shape.pill, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  metricPillText: { color: t.textPrimary, fontSize: text.microLabel.size, fontWeight: '700', lineHeight: 12 },
});
