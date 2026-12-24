import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

export interface LeafletMarker {
  id: string;
  latitude: number;
  longitude: number;
  title?: string;
  isOffline?: boolean;
}

export interface LeafletMapRef {
  centerOn: (latitude: number, longitude: number, zoom?: number) => void;
  fitCoords: (coords: { latitude: number; longitude: number }[]) => void;
}

interface LeafletMapProps {
  initialCenter: { latitude: number; longitude: number };
  initialZoom?: number;
  userLocation?: { latitude: number; longitude: number } | null;
  markers?: LeafletMarker[];
  onMarkerPress?: (id: string) => void;
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
}

// shortcut: loads Leaflet from unpkg CDN; bundle locally if full offline map chrome is required
function buildHtml(
  lat: number,
  lng: number,
  zoom: number,
  interactive: boolean
): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #0E3B39; }
    .cfd-pin {
      width: 24px; height: 24px; border-radius: 50% 50% 50% 0;
      transform: rotate(-45deg); border: 2px solid #fff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.45);
      display: flex; align-items: center; justify-content: center;
    }
    .cfd-pin-public { background: #e74c3c; }
    .cfd-pin-offline { background: #2ecc71; }
    .cfd-pin-hole { width: 8px; height: 8px; border-radius: 50%; background: #fff; }
    .cfd-user {
      width: 16px; height: 16px; border-radius: 50%;
      background: #2e86de; border: 3px solid #fff;
      box-shadow: 0 0 0 6px rgba(46, 134, 222, 0.25);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map', {
      center: [${lat}, ${lng}],
      zoom: ${zoom},
      zoomControl: false,
      attributionControl: true,
      dragging: ${interactive},
      touchZoom: ${interactive},
      doubleClickZoom: ${interactive},
      scrollWheelZoom: ${interactive},
      boxZoom: ${interactive},
      keyboard: ${interactive}
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OSM'
    }).addTo(map);
    const markerLayer = L.layerGroup().addTo(map);
    let userDot = null;

    window.__updateMarkers = function(list) {
      markerLayer.clearLayers();
      list.forEach(function(m) {
        const cls = m.isOffline ? 'cfd-pin-offline' : 'cfd-pin-public';
        const icon = L.divIcon({
          className: '',
          html: '<div class="cfd-pin ' + cls + '"><div class="cfd-pin-hole"></div></div>',
          iconSize: [28, 28],
          iconAnchor: [14, 28]
        });
        const marker = L.marker([m.latitude, m.longitude], { icon: icon }).addTo(markerLayer);
        marker.on('click', function() {
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'markerPress', id: m.id }));
          }
        });
      });
    };

    window.__updateUser = function(pos) {
      if (!pos) {
        if (userDot) { map.removeLayer(userDot); userDot = null; }
        return;
      }
      if (!userDot) {
        const icon = L.divIcon({ className: '', html: '<div class="cfd-user"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
        userDot = L.marker([pos.latitude, pos.longitude], { icon: icon, interactive: false, zIndexOffset: 1000 }).addTo(map);
      } else {
        userDot.setLatLng([pos.latitude, pos.longitude]);
      }
    };

    window.__centerOn = function(lat, lng, z) {
      map.flyTo([lat, lng], z || map.getZoom(), { duration: 0.45 });
    };

    window.__fitCoords = function(coords) {
      if (!coords || coords.length === 0) return;
      if (coords.length === 1) {
        map.flyTo([coords[0].latitude, coords[0].longitude], 15, { duration: 0.45 });
        return;
      }
      const bounds = L.latLngBounds(coords.map(function(c) { return [c.latitude, c.longitude]; }));
      map.fitBounds(bounds, { padding: [45, 45] });
    };
  </script>
</body>
</html>`;
}

export const LeafletMap = forwardRef<LeafletMapRef, LeafletMapProps>(
  function LeafletMap(
    {
      initialCenter,
      initialZoom = 14,
      userLocation = null,
      markers = [],
      onMarkerPress,
      interactive = true,
      style,
    },
    ref
  ) {
    const webViewRef = useRef<WebView<object> | null>(null);
    const [ready, setReady] = useState(false);

    const html = useMemo(
      () =>
        buildHtml(
          initialCenter.latitude,
          initialCenter.longitude,
          initialZoom,
          interactive
        ),
      // Keep initial HTML stable so updates run via injectJavaScript instead of reloading tiles
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [interactive]
    );

    const runJs = (js: string) => {
      webViewRef.current?.injectJavaScript(`${js};true;`);
    };

    useImperativeHandle(ref, () => ({
      centerOn: (latitude, longitude, zoom) => {
        if (!ready) return;
        runJs(
          `window.__centerOn && window.__centerOn(${latitude}, ${longitude}, ${zoom ?? "null"})`
        );
      },
      fitCoords: (coords) => {
        if (!ready) return;
        runJs(`window.__fitCoords && window.__fitCoords(${JSON.stringify(coords)})`);
      },
    }));

    useEffect(() => {
      if (!ready) return;
      runJs(`window.__updateMarkers && window.__updateMarkers(${JSON.stringify(markers)})`);
    }, [ready, markers]);

    useEffect(() => {
      if (!ready) return;
      runJs(`window.__updateUser && window.__updateUser(${JSON.stringify(userLocation)})`);
    }, [ready, userLocation]);

    const handleMessage = (event: WebViewMessageEvent) => {
      if (!onMarkerPress) return;
      try {
        const data = JSON.parse(event.nativeEvent.data);
        if (data?.type === "markerPress" && typeof data.id === "string") {
          onMarkerPress(data.id);
        }
      } catch {
        // Ignore malformed messages
      }
    };

    return (
      <View style={[styles.container, style]}>
        <WebView<object>
          ref={webViewRef}
          source={{ html }}
          originWhitelist={["*"]}
          javaScriptEnabled
          domStorageEnabled
          nestedScrollEnabled
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          onLoadEnd={() => setReady(true)}
          onMessage={handleMessage}
          style={styles.webview}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#0E3B39",
  },
  webview: {
    flex: 1,
    backgroundColor: "#0E3B39",
  },
});
