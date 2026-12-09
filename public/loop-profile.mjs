const photoPattern = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;
const allowedTypes = new Set(['image/png','image/jpeg','image/webp']);

export function readProfile(storage, key, fallback) {
  try {
    const value = JSON.parse(storage.get(key,'{}')) || {};
    return {
      nickname: typeof value.nickname==='string'&&value.nickname.trim() ? value.nickname : fallback,
      photo: photoPattern.test(value.photo||'') ? value.photo : '',
    };
  } catch { return { nickname:fallback, photo:'' }; }
}

export function saveProfile(storage, key, { nickname, photo }) {
  const name = nickname.trim();
  if (name.length < 2 || name.length > 24) throw new Error('닉네임을 2~24자로 입력해 주세요.');
  if (photo && !photoPattern.test(photo)) throw new Error('프로필 사진 형식을 확인해 주세요.');
  if (!storage.set(key,JSON.stringify({nickname:name,photo}))) throw new Error('브라우저에 프로필을 저장할 수 없습니다.');
}

export async function preparePhoto(file) {
  if (!allowedTypes.has(file.type)) throw new Error('JPG, PNG, WebP 사진을 선택해 주세요.');
  if (file.size > 5*1024*1024) throw new Error('사진은 최대 5MB까지 선택할 수 있어요.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    if (!bitmap.width || !bitmap.height) throw new Error();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const side = Math.min(bitmap.width,bitmap.height);
    canvas.getContext('2d').drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);
    return canvas.toDataURL('image/webp',0.88);
  } catch {
    throw new Error('사진을 열 수 없습니다. 다른 사진을 선택해 주세요.');
  } finally { bitmap?.close(); }
}
