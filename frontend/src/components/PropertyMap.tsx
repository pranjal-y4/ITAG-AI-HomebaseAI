"use client";

import { useEffect, useRef } from "react";

interface Listing {
  id: string;
  title: string;
  price: number;
  location: string;
  bedrooms: number;
  lat?: number;
  lng?: number;
  price_verdict?: { verdict: string };
  source_url?: string;
}

interface LuasStop {
  name: string;
  lat: number;
  lng: number;
  line: "green" | "red";
}

interface Props {
  listings: Listing[];
  luasStops: LuasStop[];
  center?: [number, number];
  zoom?: number;
  city?: string;
}

const LOCATION_COORDS: Record<string, [number, number]> = {
  // Dublin districts
  "dublin 1": [53.3488, -6.2590],
  "dublin 2": [53.3383, -6.2559],
  "dublin 4": [53.3278, -6.2261],
  "dublin 6": [53.3199, -6.2615],
  "dublin 8": [53.3353, -6.2814],
  "dublin 14": [53.2942, -6.2447],
  "dublin 18": [53.2749, -6.2120],
  "rathmines": [53.3230, -6.2660],
  "ranelagh": [53.3266, -6.2536],
  "sandyford": [53.2749, -6.2120],
  "dundrum": [53.2942, -6.2447],
  "co. dublin": [53.3498, -6.2603],
  "dublin": [53.3498, -6.2603],
  // Cork — match "co. cork", "cork city", "cork"
  "co. cork": [51.8985, -8.4756],
  "cork city": [51.8985, -8.4756],
  "cork": [51.8985, -8.4756],
  // Galway — match "co. galway", "galway city", "galway"
  "co. galway": [53.2707, -9.0568],
  "galway city": [53.2707, -9.0568],
  "galway": [53.2707, -9.0568],
  // Other cities
  "co. limerick": [52.6638, -8.6267],
  "limerick": [52.6638, -8.6267],
  "co. kildare": [53.1581, -6.9097],
  "kildare": [53.1581, -6.9097],
  "co. waterford": [52.2593, -7.1101],
  "waterford": [52.2593, -7.1101],
};

const TOURIST_SPOTS: Record<string, Array<{ name: string; lat: number; lng: number }>> = {
  Dublin: [
    { name: "Temple Bar", lat: 53.3455, lng: -6.2642 },
    { name: "Trinity College", lat: 53.3438, lng: -6.2546 },
    { name: "Guinness Storehouse", lat: 53.3419, lng: -6.2869 },
  ],
  Cork: [
    { name: "English Market", lat: 51.8977, lng: -8.4758 },
    { name: "Shandon Bells", lat: 51.9023, lng: -8.4777 },
  ],
  Galway: [
    { name: "Spanish Arch", lat: 53.2704, lng: -9.0533 },
    { name: "Eyre Square", lat: 53.2742, lng: -9.0487 },
  ],
};

function resolveCoords(location: string): [number, number] {
  const key = location.toLowerCase();
  for (const [k, v] of Object.entries(LOCATION_COORDS)) {
    if (key.includes(k) || k.includes(key.split(",")[0].trim())) return v;
  }
  return [53.3498, -6.2603];
}

export default function PropertyMap({
  listings,
  luasStops,
  center = [53.3498, -6.2603],
  zoom = 12,
  city = "Dublin",
}: Props) {
  const mapRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Cancel flag to handle React StrictMode double-invoke + async races
    let cancelled = false;

    // Synchronously destroy any existing map instance
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    import("leaflet").then((leaflet) => {
      if (cancelled || !containerRef.current) return;

      const L = leaflet.default ?? (leaflet as any);

      // Leaflet stamps _leaflet_id on the DOM node when initialized.
      // If a previous async call beat us here, bail out.
      const container = containerRef.current as any;
      if (container._leaflet_id) {
        try { container._leaflet_map?.remove(); } catch { /* noop */ }
        delete container._leaflet_id;
      }

      // Fix webpack-broken default icon paths
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      const map = L.map(containerRef.current, { zoomControl: false }).setView(center, zoom);
      mapRef.current = map;

      // Add zoom control top-right
      L.control.zoom({ position: "topright" }).addTo(map);

      // Base layers: street / satellite / outline
      const streetLayer = L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
        attribution: '&copy; <a href="https://carto.com/">CARTO</a>',
        maxZoom: 19,
      });
      const satelliteLayer = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "Tiles &copy; Esri",
          maxZoom: 19,
        }
      );
      const outlineLayer = L.tileLayer("https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png", {
        attribution: '&copy; <a href="https://carto.com/">CARTO</a>',
        maxZoom: 19,
      });
      streetLayer.addTo(map);
      L.control.layers(
        {
          "Street": streetLayer,
          "Satellite": satelliteLayer,
          "Outline": outlineLayer,
        },
        undefined,
        { position: "topleft", collapsed: false },
      ).addTo(map);

      // Luas line polylines
      const greenCoords = luasStops
        .filter((s) => s.line === "green")
        .map((s) => [s.lat, s.lng] as [number, number]);
      const redCoords = luasStops
        .filter((s) => s.line === "red")
        .map((s) => [s.lat, s.lng] as [number, number]);
      if (greenCoords.length > 1)
        L.polyline(greenCoords, { color: "#22c55e", weight: 3, opacity: 0.8 }).addTo(map);
      if (redCoords.length > 1)
        L.polyline(redCoords, { color: "#ef4444", weight: 3, opacity: 0.8 }).addTo(map);

      // Luas stop icons
      const stopIcon = (color: string) =>
        L.divIcon({
          className: "",
          html: `<div style="width:8px;height:8px;background:${color};border-radius:50%;border:2px solid #fff;box-shadow:0 0 8px ${color}80;"></div>`,
          iconSize: [8, 8],
          iconAnchor: [4, 4],
        });

      luasStops.forEach((stop) => {
        L.marker([stop.lat, stop.lng], {
          icon: stopIcon(stop.line === "green" ? "#22c55e" : "#ef4444"),
        })
          .addTo(map)
          .bindPopup(
            `<div style="font-family:system-ui;padding:4px 0;line-height:1.35;color:#102216"><b>${stop.name}</b><br><span style="color:#3f5b4c;font-size:12px">Luas ${stop.line === "green" ? "Green" : "Red"} Line</span></div>`
          );
      });

      // Property markers
      const segmentBuckets: Record<string, { coords: [number, number]; total: number; count: number }> = {};
      listings.forEach((listing) => {
        const coords =
          listing.lat && listing.lng
            ? ([listing.lat, listing.lng] as [number, number])
            : resolveCoords(listing.location);
        const bucketKey = `${coords[0].toFixed(3)}:${coords[1].toFixed(3)}`;
        if (!segmentBuckets[bucketKey]) {
          segmentBuckets[bucketKey] = { coords, total: 0, count: 0 };
        }
        segmentBuckets[bucketKey].total += listing.price;
        segmentBuckets[bucketKey].count += 1;

        const verdict = listing.price_verdict?.verdict || "Fair";
        const bg =
          verdict === "Good Deal" ? "#10b981" : verdict === "Overpriced" ? "#ef4444" : "#3b82f6";

        const propIcon = L.divIcon({
          className: "",
          html: `<div style="background:${bg};color:#fff;padding:4px 10px;border-radius:20px;font-size:12px;font-weight:700;white-space:nowrap;box-shadow:0 2px 12px ${bg}60;border:1.5px solid rgba(255,255,255,0.2);">€${listing.price.toLocaleString()}</div>`,
          iconAnchor: [32, 12],
        });

        L.marker(coords, { icon: propIcon })
          .addTo(map)
          .bindPopup(
            `<div style="font-family:system-ui;min-width:200px;max-width:240px;padding:4px 0;line-height:1.4;color:#102216">
              <p style="font-weight:700;font-size:14px;margin:0 0 2px">${listing.title}</p>
              <p style="color:#3f5b4c;font-size:12px;margin:0 0 6px">${listing.location}</p>
              <p style="font-size:20px;font-weight:700;margin:0 0 4px;color:#102216">€${listing.price.toLocaleString()}<span style="font-size:13px;font-weight:500;color:#355246">/mo</span></p>
              <p style="color:#355246;font-size:12px;margin:0 0 8px">${listing.bedrooms} bed · ${verdict}</p>
              ${listing.source_url ? `<a href="${listing.source_url}" target="_blank" style="color:#0f8b49;font-size:12px;text-decoration:none">View on Daft.ie →</a>` : ""}
            </div>`,
            { maxWidth: 260 }
          );
      });

      // Segment overlays to highlight high-rate clusters.
      Object.values(segmentBuckets).forEach((bucket) => {
        const avg = bucket.total / Math.max(1, bucket.count);
        const color = avg >= 2400 ? "#ef4444" : avg >= 1800 ? "#f59e0b" : "#22c55e";
        L.circle(bucket.coords, {
          radius: 200 + (bucket.count * 45),
          color,
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.14,
        })
          .addTo(map)
          .bindTooltip(`Avg €${Math.round(avg).toLocaleString()} · ${bucket.count} listing(s)`);

        // Polygon overlays for extreme-price segments.
        if (avg >= 2300) {
          const [lat, lng] = bucket.coords;
          const delta = 0.0045;
          const touristDanger = avg >= 2600;
          const polyColor = touristDanger ? "#3b82f6" : "#ef4444";
          const polygon = L.polygon(
            [
              [lat - delta, lng - delta],
              [lat - delta, lng + delta],
              [lat + delta, lng + delta],
              [lat + delta, lng - delta],
            ],
            {
              color: polyColor,
              weight: 1.5,
              fillColor: polyColor,
              fillOpacity: touristDanger ? 0.2 : 0.12,
            },
          );
          polygon
            .addTo(map)
            .bindPopup(
              touristDanger
                ? `Tourist danger zone (blue): high average rents around €${Math.round(avg).toLocaleString()}/mo.`
                : `High-price zone: average around €${Math.round(avg).toLocaleString()}/mo.`,
            );
        }
      });

      const touristSpots = TOURIST_SPOTS[city] || TOURIST_SPOTS.Dublin;
      const touristIcon = L.divIcon({
        className: "",
        html: `<div style="font-size:16px;line-height:1">⭐</div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      touristSpots.forEach((spot) => {
        L.marker([spot.lat, spot.lng], { icon: touristIcon })
          .addTo(map)
          .bindPopup(
            `<div style="font-family:system-ui;padding:4px 0;color:#102216;line-height:1.35">
              <b>${spot.name}</b><br>
              <span style="color:#3f5b4c;font-size:12px">Prime tourist place</span>
            </div>`
          );
      });

      // Legend
      const legend = (L.control as any)({ position: "bottomright" });
      legend.onAdd = () => {
        const div = L.DomUtil.create("div");
        div.style.cssText =
          "background:rgba(255,255,255,0.95);color:#102216;padding:12px 16px;border-radius:14px;font-size:12px;line-height:1.7;border:1px solid rgba(34,90,55,0.2);backdrop-filter:blur(12px);max-width:240px";
        div.innerHTML = `
          <div style="font-weight:700;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#3f5b4c;margin-bottom:6px">Legend</div>
          <div><span style="color:#10b981">●</span> Good Deal</div>
          <div><span style="color:#3b82f6">●</span> Fair Price</div>
          <div><span style="color:#ef4444">●</span> Overpriced</div>
          <div><span style="color:#3b82f6">■</span> Tourist danger zone (high rent)</div>
          <div style="margin-top:4px;border-top:1px solid rgba(34,90,55,0.16);padding-top:6px">
            <span style="color:#22c55e">━</span> Luas Green
            &nbsp;&nbsp;<span style="color:#ef4444">━</span> Red Line
          </div>`;
        return div;
      };
      legend.addTo(map);
    });

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [listings, luasStops, center, zoom, city]);

  return (
    <>
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <div ref={containerRef} style={{ width: "100%", height: "100%", minHeight: 500 }} />
    </>
  );
}
