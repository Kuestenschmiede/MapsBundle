/*
 * This file is part of con4gis, the gis-kit for Contao CMS.
 * @package con4gis
 * @author con4gis contributors (see "authors.md")
 * @license LGPL-3.0-or-later
 * @copyright (c) 2010-2026, by Küstenschmiede GmbH Software & Design
 * @link https://www.con4gis.org
 */
import Geolocation from 'ol/Geolocation';
import {Vector as VectorSource} from "ol/source";
import {Vector} from "ol/layer";
import {Point} from "ol/geom";
import Feature from 'ol/Feature';
import {Circle as CircleStyle, Fill, Icon, Stroke, Style} from 'ol/style';
import {getLanguage} from "./c4g-maps-i18n";

export const DEFAULT_USER_DIRECTION_COLOR = 'e63946';

export function getMovementBearing(heading, speed) {
    if (typeof heading !== 'number' || !Number.isFinite(heading) || heading < 0 || heading > Math.PI * 2) {
        return null;
    }
    if (typeof speed === 'number' && Number.isFinite(speed) && speed <= 0) {
        return null;
    }

    return heading === Math.PI * 2 ? 0 : heading;
}

export function normalizeDirectionColor(color) {
    let hexColor = typeof color === 'string' ? color.trim().replace(/^#/, '') : '';
    if (!/^[0-9a-f]{6}$/i.test(hexColor)) {
        hexColor = DEFAULT_USER_DIRECTION_COLOR;
    }

    return '#' + hexColor;
}

export function getLocationImageMetrics(locationStyles) {
    const styles = Array.isArray(locationStyles) ? locationStyles : (locationStyles ? [locationStyles] : []);
    let image = null;
    let size = null;

    for (const style of styles) {
        const candidate = style && typeof style.getImage === 'function' ? style.getImage() : null;
        if (!candidate) {
            continue;
        }

        const candidateSize = typeof candidate.getSize === 'function' ? candidate.getSize() : null;
        const imageSize = typeof candidate.getImageSize === 'function' ? candidate.getImageSize() : null;
        const dimensions = candidateSize && candidateSize[0] > 0 && candidateSize[1] > 0 ? candidateSize : imageSize;
        if (dimensions && dimensions[0] > 0 && dimensions[1] > 0) {
            image = candidate;
            size = dimensions;
            break;
        }

        if (!image) {
            image = candidate;
        }
    }

    let baseWidth = size ? size[0] : 24;
    let baseHeight = size ? size[1] : 24;
    if (!size && image && typeof image.getRadius === 'function' && image.getRadius() > 0) {
        baseWidth = baseHeight = image.getRadius() * 2;
    }

    let scale = image && typeof image.getScaleArray === 'function' ? image.getScaleArray() : null;
    if (!scale && image && typeof image.getScale === 'function') {
        scale = image.getScale();
    }
    if (!Array.isArray(scale)) {
        scale = [scale, scale];
    }
    const scaleX = Number.isFinite(scale[0]) ? Math.abs(scale[0]) : 1;
    const scaleY = Number.isFinite(scale[1]) ? Math.abs(scale[1]) : scaleX;

    let anchor = image && typeof image.getAnchor === 'function' ? image.getAnchor() : null;
    if (!anchor || !Number.isFinite(anchor[0]) || !Number.isFinite(anchor[1])) {
        anchor = [baseWidth / 2, baseHeight / 2];
    }
    const width = baseWidth * scaleX;
    const height = baseHeight * scaleY;

    return {
        width,
        height,
        centerOffsetX: (baseWidth / 2 - anchor[0]) * scaleX,
        centerOffsetY: (anchor[1] - baseHeight / 2) * scaleY
    };
}

export function getDirectionArrowLayout(locationStyles, heading, mapRotation = 0) {
    const metrics = getLocationImageMetrics(locationStyles);
    const rotation = heading + (Number.isFinite(mapRotation) ? mapRotation : 0);
    const directionX = Math.sin(rotation);
    const directionY = Math.cos(rotation);
    const markerEdge = Math.abs(directionX) * metrics.width / 2 + Math.abs(directionY) * metrics.height / 2;
    const size = Math.min(32, Math.max(12, Math.max(metrics.width, metrics.height) * 0.65));
    const distance = markerEdge + size * 0.45 + 2;

    return {
        size,
        rotation,
        displacement: [
            metrics.centerOffsetX + directionX * distance,
            metrics.centerOffsetY + directionY * distance
        ]
    };
}

function createDirectionArrowSource(color) {
    const path = 'M12 1 L22 23 L12 18 L2 23 Z';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">'
        + '<path d="' + path + '" fill="none" stroke="#111111" stroke-width="5" stroke-linejoin="round"/>'
        + '<path d="' + path + '" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>'
        + '<path d="' + path + '" fill="' + color + '" stroke="#111111" stroke-width="0.75" stroke-linejoin="round"/>'
        + '</svg>';

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export class UserPosition {

    constructor(mapController) {
        const scope = this;
        this.mapController = mapController;
        const lang = getLanguage(mapController.data);

        this.feature = new Feature();
        this.feature.set('tooltip', lang.TOOLTIP_POSITION);
        this.feature.set('noCursor', true);
        let layer = new Vector({
            source: new VectorSource({
                features: [this.feature]
            })
        });
        this.mapController.map.addLayer(layer);
        if (this.mapController.data && this.mapController.data.userLocationStyle) {
            this.mapController.proxy.locationStyleController.loadLocationStyles([this.mapController.data.userLocationStyle], {"done": () =>
                {
                    if (scope.mapController.proxy.locationStyleController.arrLocStyles[scope.mapController.data.userLocationStyle].style) {
                        let style = scope.mapController.proxy.locationStyleController.arrLocStyles[scope.mapController.data.userLocationStyle].style;
                        scope.locationStyle = style;
                    }
                    else {
                        let style = scope.mapController.proxy.locationStyleController.arrLocStyles[scope.mapController.data.userLocationStyle].getStyleFunction();
                        scope.mapController.proxy.locationStyleController.arrLocStyles[scope.mapController.data.userLocationStyle].style = style;
                        scope.locationStyle = style;
                    }
                    scope.feature.setStyle((feature, resolution) => scope.getPositionStyle(feature, resolution));
                }
            });
        } else {
            this.feature.setStyle((feature, resolution) => scope.getPositionStyle(feature, resolution));
        }
        let funcLocation = function(evt) {
            let coords = scope.mapController.geolocation.getPosition();
            scope.feature.set('movementBearing', getMovementBearing(
                scope.mapController.geolocation.getHeading(),
                scope.mapController.geolocation.getSpeed()
            ));
            if (!coords) {
                window.setTimeout(() => {
                    scope.mapController.geolocation.dispatchEvent('change');
                }, 200);
                return;
            }
            let point = new Point(coords);
            scope.feature.setGeometry(point);
        }
        this.mapController.geolocation.on('change', funcLocation);
        if (this.mapController.geolocation.getTracking()) {
            this.mapController.geolocation.dispatchEvent('change');
        }/*
        else {
            this.mapController.geolocation.setTracking(true)
        }*/
    }

    getPositionStyle(feature, resolution) {
        let locationStyle = this.locationStyle;
        let locationStyles = typeof locationStyle === 'function' ? locationStyle(feature, resolution) : locationStyle;
        if (!locationStyles) {
            if (!this.defaultLocationStyle) {
                const fill = new Fill({color: 'rgba(255,255,255,0.4)'});
                const stroke = new Stroke({color: '#3399CC', width: 1.25});
                this.defaultLocationStyle = new Style({
                    image: new CircleStyle({fill, stroke, radius: 5}),
                    fill,
                    stroke
                });
            }
            locationStyles = this.defaultLocationStyle;
        }
        const bearing = feature.get('movementBearing');
        if (bearing === null || bearing === undefined) {
            return locationStyles;
        }

        const rotation = this.mapController.map.getView().getRotation();
        const layout = getDirectionArrowLayout(locationStyles, bearing, rotation);
        const color = normalizeDirectionColor(this.mapController.data.userLocationDirectionColor);
        const arrow = new Icon({
            src: createDirectionArrowSource(color),
            anchor: [12, 12],
            anchorXUnits: 'pixels',
            anchorYUnits: 'pixels',
            scale: layout.size / 24,
            rotation: layout.rotation,
            displacement: layout.displacement
        });
        const styles = Array.isArray(locationStyles) ? locationStyles.slice() : (locationStyles ? [locationStyles] : []);
        const zIndex = styles.reduce((highest, style) => {
            const current = style && typeof style.getZIndex === 'function' ? style.getZIndex() : undefined;
            return Number.isFinite(current) ? Math.max(highest, current) : highest;
        }, 0) + 1;
        styles.push(new Style({image: arrow, zIndex}));

        return styles;
    }

}