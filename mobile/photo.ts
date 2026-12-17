import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { Attachment } from './api';

export async function selectPhoto(avatar = false): Promise<Attachment | undefined> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: false,
    quality: 1,
    allowsEditing: avatar && Platform.OS !== 'web',
    aspect: [1, 1],
  });
  if (result.canceled) return;
  const { uri, width, height } = result.assets[0];
  const ctx = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > 1600)
    ctx.resize(width > height ? { width: 1600 } : { height: 1600 });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.86 });
  const blob = Platform.OS === 'web' ? await (await fetch(saved.uri)).blob() : undefined;
  return { uri: saved.uri, blob };
}
