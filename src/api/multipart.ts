import { Platform } from 'react-native';

/** Axios options for a multipart/form-data body. */
export function multipart() {
  // Native: RN's networking adds the boundary itself. Web: let the browser set the whole header.
  return Platform.OS === 'web' ? {} : { headers: { 'Content-Type': 'multipart/form-data' }, transformRequest: (d: unknown) => d };
}

function mimeFromUri(uri: string): { type: string; ext: string } {
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
  if (ext === 'png') return { type: 'image/png', ext: 'png' };
  if (ext === 'webp') return { type: 'image/webp', ext: 'webp' };
  return { type: 'image/jpeg', ext: 'jpg' };
}

/** Append an image file: `{ uri, name, type }` on native, a real Blob on web. */
export async function appendImage(form: FormData, field: string, uri: string) {
  if (Platform.OS === 'web') {
    // Web picker gives blob:/data: URLs → send the real file.
    const blob = await (await fetch(uri)).blob();
    const ext = blob.type.split('/')[1] ?? 'jpg';
    form.append(field, blob, `${field}.${ext}`);
    return;
  }
  const { type, ext } = mimeFromUri(uri);
  // React Native's FormData accepts { uri, name, type } for files.
  form.append(field, { uri, name: `${field}.${ext}`, type } as unknown as Blob);
}

/** Append a voice recording: a Blob on web (webm from the browser recorder), `{ uri, name, type }` on phones (m4a). */
export async function appendAudio(form: FormData, field: string, uri: string) {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
    form.append(field, blob, `${field}.${ext}`);
    return;
  }
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase() || 'm4a';
  const type = ext === 'webm' ? 'audio/webm' : ext === '3gp' ? 'audio/3gpp' : 'audio/mp4';
  form.append(field, { uri, name: `${field}.${ext}`, type } as unknown as Blob);
}
