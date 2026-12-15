import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { track } from './analytics';
import {
  enqueueExternalDestination,
  resolveNotificationDestination,
} from '@/lib/externalRouting';

export type PushRegistrationResult =
  | { ok: true; status: 'registered' | 'already_registered'; token: string }
  | { ok: false; status: 'not_supported' | 'permission_denied' | 'missing_project_id' | 'failed'; reason: string };

type RegisterOptions = {
  requestPermission?: boolean;
};

let lastHandledResponseKey: string | null = null;
// Notifications whose campaign tap has already been sent. The response
// listener and getLastNotificationResponseAsync can both deliver the same tap
// on a cold start; the server dedups too, this just saves the round trip.
const recordedCampaignTaps = new Set<string>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let lastRegisteredUserId: string | null = null;
let lastRegisteredToken: string | null = null;

export function isNativePushSupported(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

function platformValue(): 'ios' | 'android' | 'unknown' {
  return Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'unknown';
}

function getProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

function hasUsablePermission(status: Notifications.NotificationPermissionsStatus): boolean {
  if (status.granted || status.status === Notifications.PermissionStatus.GRANTED) return true;

  const iosStatus = status.ios?.status;
  return (
    iosStatus === Notifications.IosAuthorizationStatus.AUTHORIZED ||
    iosStatus === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    iosStatus === Notifications.IosAuthorizationStatus.EPHEMERAL
  );
}

// Android 8+ shows nothing without a notification channel, and on Android 13+
// the permission prompt itself does not appear until one exists. 'default' is
// the channel Expo's push service uses when a message names none. Idempotent:
// re-creating an existing channel only updates its name/settings. No-op on iOS.
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Notifications',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

async function getGrantedPermission(requestPermission: boolean): Promise<boolean> {
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  if (hasUsablePermission(current)) return true;
  if (!requestPermission) return false;

  // The OS prompt is about to appear. shown/accepted/denied are separate events
  // because the gap between them is the number worth knowing: a low accept rate
  // is a copy problem, while never reaching `shown` is a code path problem.
  track('push_prompt_shown');
  const requested = await Notifications.requestPermissionsAsync();
  const granted = hasUsablePermission(requested);
  track(granted ? 'push_prompt_accepted' : 'push_prompt_denied', {
    permission_status: requested.status,
  });
  return granted;
}

async function getCurrentExpoPushToken(): Promise<string> {
  const projectId = getProjectId();
  if (!projectId) throw new Error('missing_project_id');

  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

export async function getCurrentDeviceExpoPushToken(): Promise<string | null> {
  if (!isNativePushSupported() || !Device.isDevice) return null;
  const hasPermission = await getGrantedPermission(false);
  if (!hasPermission) return null;
  try {
    return await getCurrentExpoPushToken();
  } catch (err) {
    if (__DEV__) console.warn('[push] current token lookup failed', err);
    return null;
  }
}

/**
 * Whether push is actually on for THIS device and this user.
 *
 * The notifications screen used to initialise its Push toggle to `false` on
 * every mount and never ask. So the switch read OFF even when the device was
 * registered and notifications were arriving — it reported the state of a
 * `useState` call, not of the world. Reported from build #9 as "the toggle
 * switches back to inactive", alongside pushes that plainly worked.
 *
 * Both halves are required and they fail independently: permission can be
 * revoked in iOS Settings while the token row survives, and the row can be
 * deleted (sign-out cleanup, the receipt sweeper removing a dead token) while
 * permission is still granted. Either one means push does not reach this
 * device, so the toggle must show off.
 *
 * Never prompts — getCurrentDeviceExpoPushToken passes requestPermission:false.
 * Opening a settings screen is not consent to be asked for permission.
 */
export async function isPushRegisteredForThisDevice(userId: string): Promise<boolean> {
  const token = await getCurrentDeviceExpoPushToken();
  if (!token) return false;

  const { data, error } = await supabase
    .from('push_tokens')
    .select('expo_push_token')
    .eq('user_id', userId)
    .eq('expo_push_token', token)
    .limit(1);

  if (error) {
    if (__DEV__) console.warn('[push] registration lookup failed', error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}

export async function registerPushTokenForUser(
  userId: string,
  options: RegisterOptions = {},
): Promise<PushRegistrationResult> {
  if (!isNativePushSupported()) {
    return { ok: false, status: 'not_supported', reason: 'Push notifications are only supported on native platforms.' };
  }
  if (!Device.isDevice) {
    return { ok: false, status: 'not_supported', reason: 'Remote push notifications require a physical device.' };
  }

  try {
    const hasPermission = await getGrantedPermission(options.requestPermission ?? false);
    if (!hasPermission) {
      return { ok: false, status: 'permission_denied', reason: 'Notification permission was not granted.' };
    }

    const token = await getCurrentExpoPushToken();
    const alreadyRegistered = lastRegisteredUserId === userId && lastRegisteredToken === token;

    const { error } = await supabase
      .from('push_tokens')
      .upsert(
        {
          user_id: userId,
          expo_push_token: token,
          platform: platformValue(),
          // Capability report for admin push campaigns (Phase 6 of
          // PUSH_BROADCAST_IMPLEMENTATION_PLAN.md). This build records
          // notification taps, so the tap-rate may count it. Older builds omit
          // both fields; an upsert that omits them leaves them as they were,
          // and a fresh row from an old build gets the false default — so
          // false/null reliably means "cannot report taps". Self-reported:
          // used for reporting only, never for targeting or authorization.
          app_version: Constants.expoConfig?.version?.slice(0, 32) ?? null,
          tap_events_supported: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,expo_push_token' },
      );

    if (error) throw error;

    // Quiet hours are meaningless without a timezone: a server-side rule
    // cannot know when 9pm is for this player (20260831020000 removed the
    // mobile quiet-hours toggle for exactly that reason). Read from the
    // device's own locale, so no native module and no rebuild is needed.
    //
    // Best effort by design: a failure here must not fail push registration,
    // which is the thing the user actually asked for. Worst case the
    // dispatcher treats them as UTC.
    void syncDeviceTimezone(userId);

    lastRegisteredUserId = userId;
    lastRegisteredToken = token;
    if (__DEV__) console.log('[push] token registered', { platform: platformValue(), alreadyRegistered });

    return { ok: true, status: alreadyRegistered ? 'already_registered' : 'registered', token };
  } catch (err) {
    if (err instanceof Error && err.message === 'missing_project_id') {
      if (__DEV__) console.warn('[push] missing EAS projectId');
      return { ok: false, status: 'missing_project_id', reason: 'EAS projectId is missing from app config.' };
    }
    if (__DEV__) console.warn('[push] registration failed', err);
    return { ok: false, status: 'failed', reason: err instanceof Error ? err.message : 'Push registration failed.' };
  }
}

export async function deleteCurrentDevicePushToken(userId: string): Promise<void> {
  if (!isNativePushSupported() || !Device.isDevice) return;

  const token = await getCurrentDeviceExpoPushToken();
  if (!token) return;

  const { error } = await supabase
    .from('push_tokens')
    .delete()
    .eq('user_id', userId)
    .eq('expo_push_token', token);

  if (error) throw error;
  if (lastRegisteredUserId === userId && lastRegisteredToken === token) {
    lastRegisteredUserId = null;
    lastRegisteredToken = null;
  }
  if (__DEV__) console.log('[push] current device token removed');
}

/**
 * Records that an admin push campaign was tapped (Phase 6, decision 8).
 *
 * Fire-and-forget: a failed analytics write must never delay or block the
 * navigation that follows. Identity is the signed-in session — the RPC takes
 * no user id, and it only counts the tap if this user was actually sent the
 * campaign on a tap-capable build.
 *
 * Admin test sends carry `test: true` and have no delivery to count against,
 * so they are skipped here rather than sent to be refused.
 */
function recordCampaignTap(response: Notifications.NotificationResponse): void {
  const data = response.notification.request.content.data as Record<string, unknown> | null | undefined;
  const campaignId = typeof data?.campaignId === 'string' ? data.campaignId : null;
  if (!campaignId || !UUID_RE.test(campaignId) || data?.test === true) return;

  const key = response.notification.request.identifier;
  if (recordedCampaignTaps.has(key)) return;
  recordedCampaignTaps.add(key);

  try {
    supabase.rpc('record_campaign_tap', { p_campaign_id: campaignId }).then(
      ({ error }) => {
        if (error && __DEV__) console.warn('[push] campaign tap not recorded', error.message);
      },
      (err: unknown) => {
        if (__DEV__) console.warn('[push] campaign tap failed', err);
      },
    );
  } catch (err) {
    if (__DEV__) console.warn('[push] campaign tap threw', err);
  }
}

export function routeFromNotificationResponse(response: Notifications.NotificationResponse): void {
  // Before routing, and even when there is nowhere to route: an unroutable
  // campaign tap is still a tap (the plan's no-destination rule).
  recordCampaignTap(response);

  const destination = resolveNotificationDestination(response.notification.request.content.data);
  if (!destination) {
    if (__DEV__) console.log('[push] notification response had no supported route');
    return;
  }

  const responseKey = `${response.notification.request.identifier}:${destination.href}`;
  if (lastHandledResponseKey === responseKey) return;
  lastHandledResponseKey = responseKey;

  if (__DEV__) console.log('[push] routing notification response', { destination });
  // Handed to useExternalLinks rather than navigated directly, so a push tap
  // goes through the same requiresAuth gate a universal link does: signed out,
  // you get sign-in with a returnTo instead of an empty authed screen.
  enqueueExternalDestination(destination);
}

/**
 * Stores the device's IANA timezone (e.g. America/New_York) on the profile,
 * for notification quiet hours. Written only when it has changed, so a player
 * who never travels writes it once.
 */
export async function syncDeviceTimezone(userId: string): Promise<void> {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return;

    const { data } = await supabase.from('profiles').select('timezone').eq('id', userId).maybeSingle();
    if (data?.timezone === tz) return;

    await supabase.from('profiles').update({ timezone: tz }).eq('id', userId);
  } catch (err) {
    if (__DEV__) console.warn('[push] timezone sync failed', err);
  }
}
