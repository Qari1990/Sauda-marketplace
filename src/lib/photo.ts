import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Shrinks a picked photo to a light JPEG so uploads are quick on mobile data and always under the server limit. */
export async function preparePhoto(uri: string, base64: boolean): Promise<string> {
  const img = await ImageManipulator.manipulate(uri, { maxWidth: 1280, maxHeight: 1600 }).renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.72, base64 });
  return base64 && out.base64 ? `data:image/jpeg;base64,${out.base64}` : out.uri;
}
