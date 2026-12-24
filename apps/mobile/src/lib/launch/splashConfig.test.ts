import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SPLASH_BACKGROUND, SPLASH_IMAGE_WIDTH } from './splashConfig';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const config = createRequire(import.meta.url)(path.join(root, 'app.config.js'));
const splash = config.plugins.find(
  (p: unknown) => Array.isArray(p) && p[0] === 'expo-splash-screen',
)[1];

describe('LaunchReveal matches the native iOS splash', () => {
  it('uses the same background and image width', () => {
    expect(SPLASH_BACKGROUND).toBe(splash.backgroundColor);
    expect(SPLASH_IMAGE_WIDTH).toBe(splash.imageWidth);
    expect(splash.resizeMode).toBe('contain');
  });

  it('uses the same image file', () => {
    const file = path.join(root, 'src/components/launch/LaunchReveal.ios.tsx');
    const required = /require\('([^']+\.png)'\)/.exec(fs.readFileSync(file, 'utf8'));
    expect(required && path.resolve(path.dirname(file), required[1]))
      .toBe(path.resolve(root, splash.image));
  });

  // LaunchReveal draws one splash for light and dark, because iOS has one. If
  // iOS gains its own or a dark variant, LaunchReveal has to follow the phone's
  // setting too.
  it('has a single iOS splash for light and dark', () => {
    expect(splash.ios).toBeUndefined();
    expect(splash.dark).toBeUndefined();
  });
});
