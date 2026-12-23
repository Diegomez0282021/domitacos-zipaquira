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

const isZipaquiraAddress = (address: string) =>
  /zipaquirá|zipaquira/i.test(address);

export function ZipaquiraAddressPicker({
  id,
  value,
  onChange,
  onInput,
  error,
}: {
  id?: string;
  value: string;
  onChange: (selection: SelectedAddress) => void;
  onInput?: (value: string) => void;
  error?: string;
}) {
  const autocompleteRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey || !autocompleteRef.current || !mapRef.current) {
      setMessage("Configura Google Maps para seleccionar una ubicación real.");
      return;
    }

    let autocomplete: google.maps.places.PlaceAutocompleteElement | undefined;
    let marker: google.maps.marker.AdvancedMarkerElement | undefined;
    let map: google.maps.Map | undefined;
    let disposed = false;

    const load = async () => {
      setOptions({
        key: apiKey,
        v: "weekly",
        language: "es",
        region: "CO",
      });
      await Promise.all([
        importLibrary("maps"),
        importLibrary("places"),
        importLibrary("marker"),
      ]);
      if (disposed || !autocompleteRef.current || !mapRef.current) return;

      map = new google.maps.Map(mapRef.current, {
        center: ZIPAQUIRA_CENTER,
        zoom: 14,
        mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID",
        restriction: { latLngBounds: ZIPAQUIRA_BOUNDS, strictBounds: true },
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
      });

      autocomplete = new google.maps.places.PlaceAutocompleteElement({
        includedRegionCodes: ["co"],
      });
      autocomplete.locationBias = ZIPAQUIRA_BOUNDS;
      autocomplete.placeholder = "Busca una dirección en Zipaquirá";
      autocomplete.setAttribute("aria-label", "Dirección de entrega");
      autocompleteRef.current.appendChild(autocomplete);

      autocomplete.addEventListener(
        "input",
        () => {
          const currentValue = (autocomplete as HTMLElement & { value?: string })
            .value;
          onInput?.(currentValue ?? "");
        },
      );
      autocomplete.addEventListener(
        "gmp-select",
        async (event: Event) => {
          const selection = event as Event & {
            placePrediction?: google.maps.places.PlacePrediction;
          };
          const prediction = selection.placePrediction;
          if (!prediction) {
            setMessage("Selecciona una dirección de las sugerencias.");
            return;
          }

          const place = prediction.toPlace();
          await place.fetchFields({
            fields: ["formattedAddress", "location"],
          });
          const location = place.location;
          const address = place.formattedAddress;
          if (!location || !address) {
            setMessage("Selecciona una dirección de las sugerencias.");
            return;
          }

          const position = { lat: location.lat(), lng: location.lng() };
          if (!isWithinZipaquira(position) || !isZipaquiraAddress(address)) {
            setMessage("Solo hacemos domicilios dentro de Zipaquirá.");
            return;
          }

          if (marker) marker.map = null;
          marker = new google.maps.marker.AdvancedMarkerElement({
            map,
            position,
            gmpDraggable: true,
          });
          map?.panTo(position);
          map?.setZoom(17);
          onChange({
            address,
            latitude: position.lat,
            longitude: position.lng,
          });
          setMessage("Ubicación válida dentro de Zipaquirá.");

          marker.addListener("dragend", () => {
            const next = marker?.position;
            if (!next) return;
            const moved =
              next instanceof google.maps.LatLng
                ? { lat: next.lat(), lng: next.lng() }
                : { lat: next.lat, lng: next.lng };
            if (!isWithinZipaquira(moved)) {
              setMessage("El punto debe permanecer dentro de Zipaquirá.");
              return;
            }
            new google.maps.Geocoder().geocode(
              { location: moved },
              (results, status) => {
                const movedAddress = results?.[0]?.formatted_address;
                if (
                  status !== "OK" ||
                  !movedAddress ||
                  !isZipaquiraAddress(movedAddress)
                ) {
                  setMessage("El punto debe estar dentro de Zipaquirá.");
                  return;
                }
                onChange({
                  address: movedAddress,
                  latitude: moved.lat,
                  longitude: moved.lng,
                });
                setMessage("Ubicación válida dentro de Zipaquirá.");
              },
            );
          });
        },
      );
    };

    void load().catch(() => {
      if (!disposed) {
        setMessage("No se pudo cargar Google Maps. Puedes intentar de nuevo.");
      }
    });

    return () => {
      disposed = true;
      if (marker) marker.map = null;
      if (autocomplete && autocompleteRef.current?.contains(autocomplete)) {
        autocompleteRef.current.removeChild(autocomplete);
      }
    };
  }, [onChange, onInput]);

  return (
    <div id={id} className="zipaquirá-address-picker">
      <div className={`form-field ${error ? "has-error" : ""}`}>
        <span>Dirección de entrega</span>
        <div ref={autocompleteRef} className="zipaquirá-address-picker__input">
          {value && !import.meta.env.VITE_GOOGLE_MAPS_API_KEY ? value : null}
        </div>
        {error ? <small>{error}</small> : <small>{message}</small>}
      </div>
      <div
        ref={mapRef}
        className="zipaquirá-address-picker__map"
        aria-label="Mapa de entrega"
      />
    </div>
  );
}
