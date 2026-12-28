import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface ChosenPhoto {
  /** For showing it before it is saved. */
  uri: string;
  jpeg: Uint8Array<ArrayBuffer>;
}

/**
 * The studio keeps the photo at 256 x 256 (backend src/lib/photo-store.ts), so this leaves room for sharp screens and still uploads
 * within the 20 seconds of a request (api-client.ts) on a very weak network.
 */
const MAX_SIDE = 512;
const CROP_SQUARE: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 };

/**
 * A new, small, square JPEG: it uploads on a weak network, is always a type the backend takes, and leaves
 * the place the picture was taken behind. The iPhone's crop screen can hand over a wide picture; the backend would
 * then cut it around a face, which need not be the part shown here.
 *
 * A picture is lost when Android kills the app behind the camera. ImagePicker.getPendingResultAsync does not help: Expo
 * saves the pick only when the screen is closed in order (tried on Android 15 with "am kill", 2026-12-28).
 */
async function prepare({ canceled, assets }: ImagePicker.ImagePickerResult): Promise<ChosenPhoto | null> {
  if (canceled) return null;
  const image = await ImageManipulator.manipulate(assets[0].uri, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE }).renderAsync();
  const side = Math.min(image.width, image.height);
  const middle = { originX: Math.floor((image.width - side) / 2), originY: Math.floor((image.height - side) / 2), width: side, height: side };
  const square = await ImageManipulator.manipulate(image).crop(middle).renderAsync();
  const { uri, base64 } = await square.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!base64) throw new Error('The picture could not be read.');
  return { uri, jpeg: Uint8Array.from(atob(base64), character => character.charCodeAt(0)) };
}

/** Null when the person changes their mind. */
export async function choosePhoto(): Promise<ChosenPhoto | null> {
  // No permission is asked: the phone's own gallery opens and hands over only the picture chosen.
  return prepare(await ImagePicker.launchImageLibraryAsync(CROP_SQUARE));
}

/** Its message says what to do, unlike the errors of the picker. */
export class CameraError extends Error {}

/** Null when the person changes their mind. */
export async function takePhoto(): Promise<ChosenPhoto | null> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) throw new CameraError('Allow the camera for WedTrack Staff in the settings of your phone, then try again.');
  const taken = await ImagePicker.launchCameraAsync(CROP_SQUARE).catch(() => {
    // Android 9 and older also ask for storage here, and a phone may have no camera app.
    throw new CameraError('Could not open the camera. Allow the camera and storage for WedTrack Staff in the settings of your phone, or choose a photo from the gallery.');
  });
  return prepare(taken);
}
