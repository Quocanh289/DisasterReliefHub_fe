import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild } from '@angular/core';
import * as L from 'leaflet';
import { GeoLocation } from '../../../core/models/models';

export type MarkerColor = 'red' | 'blue' | 'green' | 'orange' | 'purple';
export interface MapMarker {
  location: GeoLocation;
  label?: string;
  color?: MarkerColor;
}

@Component({
  selector: 'app-map-picker',
  standalone: true,
  template: '<div #mapContainer class="map-picker" [class.is-selectable]="selectable" aria-label="Bản đồ OpenStreetMap"></div>',
  styleUrl: './map-picker.component.scss'
})
export class MapPickerComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLDivElement>;
  @Input() value: GeoLocation | null = null;
  @Input() markers: MapMarker[] = [];
  @Input() selectable = true;
  @Output() valueChange = new EventEmitter<GeoLocation>();

  private map?: L.Map;
  private selectedMarker?: L.Marker;
  private markerLayers: L.Marker[] = [];
  private resizeObserver?: ResizeObserver;
  private resizeFrame?: number;

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    if (this.resizeFrame !== undefined) cancelAnimationFrame(this.resizeFrame);
    this.map?.remove();
    this.map = undefined;
  }

  ngAfterViewInit(): void {
    this.initializeMap();
    this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize({ pan: false }));
    this.resizeObserver.observe(this.mapContainer.nativeElement);
    this.resizeFrame = requestAnimationFrame(() => this.map?.invalidateSize({ pan: false }));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.map) {
      this.renderMarkers();
      if (changes['value']) this.moveSelectedMarker();
    }
  }

  private initializeMap(): void {
    L.Icon.Default.mergeOptions({
      iconRetinaUrl: 'assets/leaflet/marker-icon-2x.png',
      iconUrl: 'assets/leaflet/marker-icon.png',
      shadowUrl: 'assets/leaflet/marker-shadow.png'
    });
    this.map = L.map(this.mapContainer.nativeElement).setView([21.0285, 105.8542], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(this.map);
    if (this.selectable) {
      this.map.on('click', (event: L.LeafletMouseEvent) => {
        const location = { longitude: event.latlng.lng, latitude: event.latlng.lat };
        this.value = location;
        this.valueChange.emit(location);
        this.moveSelectedMarker();
      });
    }
    this.renderMarkers();
    this.moveSelectedMarker();
  }

  private renderMarkers(): void {
    if (!this.map) return;
    this.markerLayers.forEach((marker) => marker.remove());
    this.markerLayers = [];
    for (const markerData of this.markers) {
      const latLng: L.LatLngTuple = [markerData.location.latitude, markerData.location.longitude];
      const marker = L.marker(latLng, {
        title: markerData.label,
        icon: this.createMarkerIcon(markerData.color ?? 'red')
      }).addTo(this.map);
      if (markerData.label) {
        const popup = document.createElement('span');
        popup.textContent = markerData.label;
        marker.bindPopup(popup);
      }
      this.markerLayers.push(marker);
    }
  }

  private createMarkerIcon(color: MarkerColor): L.DivIcon {
    return L.divIcon({
      className: `leaflet-relief-marker leaflet-relief-marker-${color}`,
      html: '<span></span>',
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    });
  }

  private moveSelectedMarker(): void {
    if (!this.map || !this.value) return;
    const latLng: L.LatLngTuple = [this.value.latitude, this.value.longitude];
    if (this.selectedMarker) {
      this.selectedMarker.setLatLng(latLng);
    } else {
      this.selectedMarker = L.marker(latLng).addTo(this.map);
    }
    this.map.panTo(latLng);
  }
}
