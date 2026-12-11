import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
// expo-router's own dependency (not re-exported), so this is the same
// navigation context the router uses.
import { ThemeProvider as NavThemeProvider, useTheme as useNavTheme } from '@react-navigation/native';
import { AuthBackground } from '@/components/auth/AuthBackground';
import { useTheme } from '@/theme';

// Every sign-in step (sign-in, forgot-password, auth/code, auth/reset) shares
// one photo background, mounted here once. The group adds nothing to the URLs.
// auth/confirm is left outside on purpose: it is an email-link landing, not a
// step of this flow.
//
// Screens must be see-through for the photo to show. contentStyle covers the
// native stack; on web every screen also sits in a Background that paints the
// navigation theme's background colour, hence the theme override below.
// `fade` rather than a slide, because with transparent screens a slide shows
// both forms at once.
export default function AuthLayout() {
  const { roles } = useTheme();
  const navTheme = useNavTheme();
  return (
    <View style={[s.root, { backgroundColor: roles.background }]}>
      <AuthBackground />
      <NavThemeProvider value={{ ...navTheme, colors: { ...navTheme.colors, background: 'transparent' } }}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: 'transparent' },
            animation: 'fade',
          }}
        />
      </NavThemeProvider>
    </View>
  );
}

const s = StyleSheet.create({ root: { flex: 1 } });
