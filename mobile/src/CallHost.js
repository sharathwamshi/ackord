import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Animated, AppState, BackHandler, DeviceEventEmitter, PanResponder, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getServer, getToken } from './api'

const BOX_W = 240
const BAR_H = 52
const BOX_H = 180 + BAR_H

// Tells the app whether the call has been joined and whether the mic and camera are on.
const stateJs = `
  (function(){
    if (window.__ackState) return; window.__ackState = true;
    var on = function(src){
      var b = document.querySelector('button[data-lk-source="' + src + '"]');
      return b ? b.getAttribute('data-lk-enabled') === 'true' : null;
    };
    // When the page is as small as the floating box, lay one video over everything.
    var picture = function(){
      var pip = document.getElementById('ackPip');
      var src = null, local = false;
      if (window.innerWidth <= 260) {
        var tiles = Array.prototype.slice.call(document.querySelectorAll('.lk-participant-tile')).filter(function(t){
          var v = t.querySelector('video');
          return v && v.srcObject && t.getAttribute('data-lk-video-muted') !== 'true';
        });
        // Screen share first, then the other person, then yourself.
        var score = function(t){
          return (t.getAttribute('data-lk-local-participant') === 'true' ? 0 : 2) + (t.getAttribute('data-lk-source') === 'screen_share' ? 1 : 0);
        };
        tiles.sort(function(a, b){ return score(b) - score(a) });
        if (tiles[0]) { src = tiles[0].querySelector('video').srcObject; local = score(tiles[0]) === 0; }
      }
      if (!src) { if (pip) pip.remove(); return false; }
      if (!pip) {
        pip = document.createElement('video');
        pip.id = 'ackPip'; pip.muted = true; pip.autoplay = true; pip.playsInline = true;
        pip.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;object-fit:cover;z-index:2147483647;background:#111318';
        document.body.appendChild(pip);
      }
      if (pip.srcObject !== src) pip.srcObject = src;
      pip.style.transform = local ? 'scaleX(-1)' : 'none';
      if (pip.paused) pip.play().catch(function(){});
      return true;
    };
    setInterval(function(){
      try {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          joined: !!document.querySelector('.lk-control-bar'), mic: on('microphone'), cam: on('camera'), picture: picture()
        }));
      } catch (e) {}
    }, 700);
  })();
  true;
`
const toggleJs = (src) => `(function(){ var b = document.querySelector('button[data-lk-source="${src}"]'); if (b) b.click(); })(); true;`

function Round({ icon, off, label, onPress, color }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: color || (off ? '#D92D20' : 'rgba(255,255,255,.18)') }}>
      <Text style={{ fontSize: 17, color: '#fff', fontWeight: '800' }}>{icon}</Text>
      {off && <View style={{ position: 'absolute', width: 28, height: 3, backgroundColor: '#fff', transform: [{ rotate: '45deg' }] }} />}
    </Pressable>
  )
}

// Android's WebView has no camera or mic called "default", so drop that id and retry plainly.
const callFixJs = `
  (function(){
    var md = navigator.mediaDevices;
    if (!md || md.__ackFixed) return;
    md.__ackFixed = true;
    var orig = md.getUserMedia.bind(md);
    var clean = function(c){
      try {
        var n = JSON.parse(JSON.stringify(c || {}));
        ['audio', 'video'].forEach(function(k){
          if (n[k] && typeof n[k] === 'object' && n[k].deviceId) {
            var d = n[k].deviceId;
            if (d === 'default' || d.exact === 'default' || d.ideal === 'default') delete n[k].deviceId;
          }
        });
        return n;
      } catch (e) { return c }
    };
    md.getUserMedia = function(c){
      return orig(clean(c)).catch(function(){
        var plain = {};
        if (c && c.audio) plain.audio = true;
        if (c && c.video) plain.video = true;
        return orig(plain);
      });
    };
  })();
  true;
`

const fixCss = `
  (function(){
    var st = document.createElement('style');
    st.innerHTML = '.prejoin-card input, .prejoin-card select, .lk-prejoin input, .lk-username-input, .meeting-wrap input, .meeting-wrap textarea, .meeting-wrap select, .lk-chat-form-input, .lk-form-control { background:#2b2d36 !important; color:#ffffff !important; border:1px solid #3a3d4a !important; box-shadow:none !important; } .prejoin-card input:focus, .meeting-wrap input:focus, .lk-chat-form-input:focus { border-color:#6366f1 !important; } input::placeholder, textarea::placeholder { color:#9AA0B2 !important; } .meeting-bar { padding:0 8px !important; gap:6px !important; flex-wrap:nowrap !important; } .meeting-bar > * { flex-shrink:0 !important; } .meeting-bar > .row { flex:1 1 auto !important; flex-shrink:1 !important; min-width:0 !important; } .meeting-bar > .row > :first-child { display:none !important; } .meeting-bar > .row b { display:block !important; min-width:0 !important; white-space:nowrap !important; overflow:hidden !important; text-overflow:ellipsis !important; font-size:14px !important; } .meeting-bar .btn { white-space:nowrap !important; padding:0 8px !important; font-size:12px !important; } .meeting-bar .btn, .meeting-bar .btn:hover, .meeting-bar .btn:active, .meeting-bar .btn:focus, .btn.dark, .btn.dark:hover, .btn.dark:active, .btn.dark:focus { background:rgba(255,255,255,.12) !important; border-color:rgba(255,255,255,.25) !important; color:#ffffff !important; } @media (max-width: 260px) { .meeting-bar, .lk-control-bar, .lk-chat, .lk-participant-metadata, .lk-toast, .lk-focus-toggle-button { display:none !important; } .lk-grid-layout { padding:0 !important; gap:2px !important; } .lk-participant-tile { min-height:100px !important; } .lk-video-conference, .lk-video-conference-inner, .meeting-wrap { min-width:0 !important; min-height:0 !important; } }';
    document.head.appendChild(st);
  })();
  true;
`

const audioFix = `
  (function(){
    if (window.__ackAudioFix) return; window.__ackAudioFix = true;
    var wake = function(){
      document.querySelectorAll('audio').forEach(function(a){
        try { a.muted = false; a.volume = 1; if (a.paused && a.srcObject) a.play().catch(function(){}) } catch(e){}
      })
    };
    setInterval(wake, 1500);
    ['touchstart','click'].forEach(function(ev){ document.addEventListener(ev, wake, true) });
  })();
  true;
`

// The "Meeting" route. It only hands the call to CallHost, so the call isn't tied to a screen.
export function OpenCall({ route, navigation }) {
  useEffect(() => {
    DeviceEventEmitter.emit('call:open', route.params)
    navigation.goBack()
  }, [route.params, navigation])
  return null
}

// The call page. It is never reloaded when the call is minimised, only resized.
function CallView({ id, video, onLeave, webRef, onState }) {
  const server = getServer()
  const [ready, setReady] = useState(Platform.OS !== 'android')
  const [webKey, setWebKey] = useState(0)
  const allOk = useRef(false)

  const checkPerms = useCallback(async () => {
    const camera = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA)
    const mic = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)
    return camera && mic
  }, [])

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined
    PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.CAMERA, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO])
      .catch(() => {})
      .then(() => checkPerms())
      .then((ok) => { allOk.current = ok })
      .finally(() => setReady(true))
    const sub = AppState.addEventListener('change', async (st) => {
      if (st !== 'active') return
      const ok = await checkPerms()
      if (ok && !allOk.current) setWebKey((k) => k + 1)
      allOk.current = ok
    })
    return () => sub.remove()
  }, [checkPerms])

  if (!ready) return <View style={{ flex: 1 }} />
  const inject = `try{localStorage.setItem('ackord.token', ${JSON.stringify(getToken())})}catch(e){}; true;`
  return (
    <WebView ref={webRef} key={webKey} source={{ uri: `${server}/app/meet/${id}?video=${video ? 1 : 0}` }}
      injectedJavaScriptBeforeContentLoaded={inject + callFixJs}
      onMessage={(e) => { try { onState(JSON.parse(e.nativeEvent.data)) } catch (err) { /* not a state message */ } }}
      injectedJavaScript={fixCss + audioFix + stateJs}
      mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback
      mediaCapturePermissionGrantType="grant" javaScriptEnabled domStorageEnabled
      onNavigationStateChange={(st) => { if (st.url && !st.url.includes('/app/meet/') && !st.loading) onLeave() }}
      style={{ flex: 1, backgroundColor: '#111318' }} />
  )
}

// Keeps the call above the app: full screen, or a small box you can drag around.
export function CallHost() {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [call, setCall] = useState(null)
  const [small, setSmall] = useState(false)
  const pos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current
  const at = useRef({ x: 0, y: 0 })
  const area = useRef({})
  const webRef = useRef(null)
  const [state, setState] = useState({ joined: false, mic: null, cam: null })
  area.current = { maxX: width - BOX_W - 8, maxY: height - BOX_H - insets.bottom - 60, minY: insets.top + 8 }

  const minimise = useCallback(() => {
    at.current = { x: area.current.maxX, y: area.current.maxY }
    pos.setValue(at.current)
    setSmall(true)
  }, [pos])

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => pos.setValue({ x: at.current.x + g.dx, y: at.current.y + g.dy }),
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) { setSmall(false); return }
      const { maxX, maxY, minY } = area.current
      at.current = { x: Math.min(maxX, Math.max(8, at.current.x + g.dx)), y: Math.min(maxY, Math.max(minY, at.current.y + g.dy)) }
      Animated.spring(pos, { toValue: at.current, useNativeDriver: false }).start()
    },
  })).current

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('call:open', (params) => {
      setCall((current) => {
        if (current && current.id === params.id) return current
        setState({ joined: false, mic: null, cam: null })
        return params
      })
      setSmall(false)
    })
    return () => sub.remove()
  }, [])

  useEffect(() => {
    if (!call || small) return undefined
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { minimise(); return true })
    return () => sub.remove()
  }, [call, small, minimise])

  if (!call) return null
  const end = () => { setCall(null); setSmall(false); setState({ joined: false, mic: null, cam: null }) }
  const toggle = (src) => webRef.current && webRef.current.injectJavaScript(toggleJs(src))
  return (
    <Animated.View style={small
      ? { position: 'absolute', left: 0, top: 0, width: BOX_W, height: BOX_H, borderRadius: 14, overflow: 'hidden', elevation: 12, backgroundColor: '#111318', transform: pos.getTranslateTransform() }
      : [StyleSheet.absoluteFill, { backgroundColor: '#111318', paddingTop: insets.top, paddingBottom: insets.bottom, transform: [{ translateX: 0 }, { translateY: 0 }] }]}>
      {!small && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 }}>
          <Pressable onPress={minimise} hitSlop={10} accessibilityLabel="Minimize call" style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,.15)', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 20, height: 16, borderWidth: 2, borderColor: '#fff', borderRadius: 3, alignItems: 'flex-end', justifyContent: 'flex-end', padding: 1 }}>
              <View style={{ width: 9, height: 6, backgroundColor: '#fff', borderRadius: 1 }} />
            </View>
          </Pressable>
          <Pressable onPress={end} hitSlop={10}><Text style={{ color: '#FF8A80', fontSize: 16, fontWeight: '600' }}>End</Text></Pressable>
        </View>
      )}
      <CallView key={call.id} id={call.id} video={call.video} onLeave={end} webRef={webRef} onState={setState} />
      {small && <View style={{ height: BAR_H }} />}
      {small && (
        <View {...pan.panHandlers} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: BAR_H, alignItems: 'center', justifyContent: 'center', backgroundColor: state.joined && state.picture ? 'transparent' : '#1F2129' }}>
          {!(state.joined && state.picture) && <Text style={{ color: '#fff', fontWeight: '700' }}>{!state.joined ? 'Tap to join the call' : call.video ? 'Camera is off' : '📞 Voice call'}</Text>}
        </View>
      )}
      {small && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: BAR_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', backgroundColor: '#111318' }}>
          <Round icon="🎤" label="Microphone" off={state.mic === false} onPress={() => toggle('microphone')} />
          <Round icon="📹" label="Camera" off={state.cam === false} onPress={() => toggle('camera')} />
          <Round icon="⤢" label="Full screen" onPress={() => setSmall(false)} />
          <Round icon="✕" label="End call" color="#D92D20" onPress={end} />
        </View>
      )}
    </Animated.View>
  )
}