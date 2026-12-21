import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { useEffect, useRef, useState } from "react";
import {
  isWithinZipaquira,
  ZIPAQUIRA_BOUNDS,
  ZIPAQUIRA_CENTER,
} from "../lib/zipaquiraLocation";

export interface SelectedAddress {
  address: string;
  latitude: number;
  longitude: number;
}

export function ZipaquiraAddressPicker({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (selection: SelectedAddress) => void;
  error?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey || !inputRef.current || !mapRef.current) {
      setMessage(
        "Configura Google Maps para seleccionar una ubicación real.",
      );
      return;
    }

    let autocomplete: google.maps.places.Autocomplete | undefined;
    let marker: google.maps.Marker;
    let map: google.maps.Map;
    let disposed = false;

    const load = async () => {
      setOptions({
        key: apiKey,
        v: "weekly",
        language: "es",
        region: "CO",
      });
      await Promise.all([importLibrary("maps"), importLibrary("places")]);
      if (disposed || !inputRef.current || !mapRef.current) return;

      map = new google.maps.Map(mapRef.current, {
        center: ZIPAQUIRA_CENTER,
        zoom: 14,
        restriction: { latLngBounds: ZIPAQUIRA_BOUNDS, strictBounds: true },
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
      });
      autocomplete = new google.maps.places.Autocomplete(inputRef.current, {
        bounds: ZIPAQUIRA_BOUNDS,
        strictBounds: true,
        componentRestrictions: { country: "co" },
        fields: ["formatted_address", "geometry", "name"],
      });
      autocomplete.addListener("place_changed", () => {
        const place = autocomplete?.getPlace();
        const location = place?.geometry?.location;
        if (!location || !place.formatted_address) {
          setMessage("Selecciona una dirección de las sugerencias.");
          return;
        }
        const position = { lat: location.lat(), lng: location.lng() };
        if (
          !isWithinZipaquira(position) ||
          !/zipaquirá|zipaquira/i.test(place.formatted_address)
        ) {
          setMessage("Solo hacemos domicilios dentro de Zipaquirá.");
          return;
        }
        marker?.setMap(null);
        marker = new google.maps.Marker({ map, position, draggable: true });
        map.panTo(position);
        map.setZoom(17);
        onChange({
          address: place.formatted_address,
          latitude: position.lat,
          longitude: position.lng,
        });
        setMessage("Ubicación válida dentro de Zipaquirá.");
        marker.addListener("dragend", () => {
          const next = marker.getPosition();
          if (!next) return;
          const moved = { lat: next.lat(), lng: next.lng() };
          if (!isWithinZipaquira(moved)) {
            setMessage("El punto debe permanecer dentro de Zipaquirá.");
            return;
          }
          new google.maps.Geocoder().geocode(
            { location: moved },
            (results, status) => {
              const address = results?.[0]?.formatted_address;
              if (
                status !== "OK" ||
                !address ||
                !/zipaquirá|zipaquira/i.test(address)
              ) {
                setMessage("El punto debe estar dentro de Zipaquirá.");
                return;
              }
              onChange({
                address,
                latitude: moved.lat,
                longitude: moved.lng,
              });
              setMessage("Ubicación válida dentro de Zipaquirá.");
            },
          );
        });
      });
    };

    void load().catch(() => {
      if (!disposed) {
        setMessage("No se pudo cargar Google Maps. Puedes intentar de nuevo.");
      }
    });
    return () => {
      disposed = true;
      marker?.setMap(null);
    };
  }, [onChange, value]);

  return (
    <div className="zipaquirá-address-picker">
      <div className={`form-field ${error ? "has-error" : ""}`}>
        <span>Dirección de entrega</span>
        <input
          ref={inputRef}
          defaultValue={value}
          placeholder="Busca una dirección en Zipaquirá"
          autoComplete="street-address"
          aria-label="Dirección de entrega"
        />
        {error ? <small>{error}</small> : <small>{message}</small>}
      </div>
      <div ref={mapRef} className="zipaquirá-address-picker__map" aria-label="Mapa de entrega" />
    </div>
  );
}
