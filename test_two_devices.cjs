const https = require('https');

function post(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const postData = JSON.stringify(body);
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, raw: data }); }
      });
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, raw: data }); }
      });
    }).on('error', reject);
  });
}

(async () => {
  const user = { id: 6745727305, first_name: 'ᅠ' };

  console.log('--- 1. Fetching current cloud state for user 6745727305 ---');
  const initialCloud = await get('https://vk-music-tma.pages.dev/api/shared-favs?userId=6745727305');
  const cloudTracks = initialCloud.data?.profile?.tracks || [];
  console.log('Current cloud tracks count:', cloudTracks.length);

  // Device 1 (PC) has the cloud tracks in memory
  let device1_localTracks = [...cloudTracks];
  // Device 2 (iPhone) has the cloud tracks in memory
  let device2_localTracks = [...cloudTracks];

  console.log('\n--- 2. User on Device 1 (PC) likes a NEW track: "PC Exclusive Beat" ---');
  const newTrackPC = {
    id: 'track_pc_test_101',
    title: 'PC Exclusive Beat',
    artist: 'PC Producer',
    duration: 210,
    audioUrl: 'https://example.com/pc_audio.mp3',
    coverUrl: 'https://example.com/pc_cover.jpg',
    isLiked: true,
  };

  // Device 1 updates local state
  device1_localTracks = [newTrackPC, ...device1_localTracks];

  // Device 1 calls toggle_like
  console.log('Device 1 sending toggle_like...');
  const likeRes1 = await post('https://vk-music-tma.pages.dev/api/shared-favs', {
    action: 'toggle_like',
    user: user,
    trackId: newTrackPC.id,
    track: newTrackPC,
    isLiked: true,
    tracks: device1_localTracks.slice(0, 300),
  });
  console.log('Server response to Device 1 like:', likeRes1.data?.ok, 'count:', likeRes1.data?.count);

  console.log('\n--- 3. User opens Device 2 (iPhone) ---');
  console.log('Device 2 currently has local tracks count:', device2_localTracks.length);
  console.log('Device 2 calls sync_favorites...');
  const syncRes2 = await post('https://vk-music-tma.pages.dev/api/shared-favs', {
    action: 'sync_favorites',
    user: user,
    tracks: device2_localTracks.slice(0, 300),
    playlists: [],
    friends: [],
    clientUpdatedAt: Date.now() - 60000,
  });

  console.log('Device 2 sync_favorites response ok:', syncRes2.data?.ok, 'count:', syncRes2.data?.tracks?.length, 'source:', syncRes2.data?.source);
  const returnedTracks = syncRes2.data?.tracks || [];
  console.log('First 3 tracks returned to Device 2:');
  returnedTracks.slice(0, 3).forEach((t, i) => console.log(`  ${i}: ${t.id} - ${t.artist} - ${t.title}`));

  const isPcTrackOnDevice2 = returnedTracks.some(t => t.id === newTrackPC.id);
  console.log('Did Device 2 receive the track added from PC?', isPcTrackOnDevice2);

  // Now Device 2 applies the store merge logic:
  const serverTracks = returnedTracks;
  const currentLocal = device2_localTracks;
  const serverIds = new Set(serverTracks.map(t => String(t.id)));
  const localIds = new Set(currentLocal.map(t => String(t.id)));
  const localOnly = currentLocal.filter(t => t?.id && !serverIds.has(String(t.id)));
  const serverOnly = serverTracks.filter(t => t?.id && !localIds.has(String(t.id)));
  const trackMap = new Map();
  for (const t of localOnly) trackMap.set(String(t.id), { ...t, isLiked: true });
  for (const t of serverOnly) if (!trackMap.has(String(t.id))) trackMap.set(String(t.id), { ...t, isLiked: true });
  const baseTracks = currentLocal.length > 0 ? currentLocal : serverTracks;
  for (const t of baseTracks) if (!trackMap.has(String(t.id))) trackMap.set(String(t.id), { ...t, isLiked: true });
  for (const t of serverTracks) if (!trackMap.has(String(t.id))) trackMap.set(String(t.id), { ...t, isLiked: true });
  const finalDevice2Tracks = Array.from(trackMap.values());

  console.log('Device 2 final tracks count after store update:', finalDevice2Tracks.length);
  console.log('Device 2 first track:', finalDevice2Tracks[0]?.title);

  // Cleanup
  console.log('\n--- Cleanup ---');
  await post('https://vk-music-tma.pages.dev/api/shared-favs', {
    action: 'toggle_like',
    user: user,
    trackId: newTrackPC.id,
    isLiked: false,
    tracks: cloudTracks,
  });
})();
