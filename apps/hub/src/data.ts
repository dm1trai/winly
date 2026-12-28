import appsJson from "./generated/apps.json";
import componentsJson from "./generated/components.json";
import wallpapersJson from "./generated/wallpapers.json";
import soundsJson from "./generated/sounds.json";
import type { AppCatalog, ComponentDef, SoundDef, WallpaperDef } from "./types";

export const APP_CATALOG = appsJson as unknown as AppCatalog;
export const COMPONENTS = componentsJson as unknown as ComponentDef[];
export const WALLPAPERS = wallpapersJson as unknown as WallpaperDef[];
export const SOUNDS = soundsJson as unknown as SoundDef[];

export const APP_BY_ID = new Map(APP_CATALOG.apps.map((app) => [app.id, app]));
export const COMPONENT_BY_ID = new Map(COMPONENTS.map((component) => [component.id, component]));
export const SOUND_BY_ID = new Map(SOUNDS.map((sound) => [sound.id, sound]));
