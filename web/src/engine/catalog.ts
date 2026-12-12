import type { Direction, Part, PartId, XYZ } from './types';

function define(
  id: PartId,
  name: string,
  category: Part['category'],
  material: string,
  detail: string,
  center: XYZ,
  size: XYZ,
  exits: Direction[],
  spread: XYZ
): Part {
  return { id, name, category, material, detail, center, size, exits, spread };
}

/** Millimetres. +Z faces the subject. Spread offsets are presentation space only. */
export const PARTS: Part[] = [
  define(
    'sensor',
    'Image sensor',
    'Core',
    'Silicon & gold',
    'Converts focused light into the electrical signal that forms the image.',
    [6, -4, -7.5],
    [38, 26, 5],
    ['rear', 'front'],
    [0, 0, -40]
  ),
  define(
    'processor',
    'Processor board',
    'Core',
    'FR-4 & copper',
    'Reads the sensor and processes each exposure into a digital image.',
    [6, -4, -12.5],
    [44, 40, 5],
    ['rear', 'front'],
    [0, 0, -80]
  ),
  define(
    'shutter',
    'Focal-plane shutter',
    'Core',
    'Carbon composite',
    'Controls how long the sensor is exposed to the light entering through the lens.',
    [6, -4, -1.5],
    [44, 38, 7],
    ['front', 'rear'],
    [0, 0, 25]
  ),
  define(
    'filter',
    'Optical filter',
    'Core',
    'Coated glass',
    'Protects the sensor and filters infrared light before it reaches the shutter.',
    [6, -4, 7],
    [38, 26, 10],
    ['front', 'rear'],
    [0, 0, 50]
  ),
  define(
    'frame',
    'Inner chassis',
    'Core',
    'Magnesium alloy',
    'Holds the optical stack in alignment inside a hollow central channel.',
    [6, -5, -1.5],
    [60, 58, 27],
    ['down', 'up', 'rear', 'front'],
    [0, 0, 0]
  ),
  define(
    'battery',
    'Battery pack',
    'Core',
    'Lithium-ion cell',
    'Supplies power to the shutter, imaging electronics and display.',
    [-43.5, -5, -1.5],
    [39, 58, 27],
    ['down', 'left'],
    [-49, 0, 0]
  ),
  define(
    'door',
    'Battery door',
    'Body',
    'Coated aluminum',
    'Closes the left end of the battery compartment.',
    [-66.5, -5, -1.5],
    [7, 58, 27],
    ['left'],
    [-91, 0, 0]
  ),
  define(
    'board',
    'Power board',
    'Core',
    'FR-4 & copper',
    'Distributes power between the ports and the camera electronics.',
    [50, -5, -1.5],
    [28, 58, 27],
    ['right', 'down'],
    [44, 0, 0]
  ),
  define(
    'ports',
    'Port panel',
    'Body',
    'Coated aluminum',
    'Houses the external connections on the right side of the body.',
    [67, -5, -1.5],
    [6, 58, 27],
    ['right'],
    [81, 0, 0]
  ),
  define(
    'glass',
    'Front element',
    'Lens',
    'Optical glass',
    'Collects incoming light through a coated front surface.',
    [6, -4, 66.5],
    [63, 63, 7],
    ['front'],
    [0, 0, 239]
  ),
  define(
    'optics',
    'Optical barrel',
    'Lens',
    'Anodized aluminum',
    'Keeps the optical elements concentric with the lens mount.',
    [6, -4, 58.5],
    [64, 64, 9],
    ['front'],
    [0, 0, 210]
  ),
  define(
    'focus',
    'Focus ring',
    'Lens',
    'Rubber & aluminum',
    'Moves the focusing group to bring the subject into focus.',
    [6, -4, 45.5],
    [68, 68, 17],
    ['front'],
    [0, 0, 176]
  ),
  define(
    'aperture',
    'Aperture ring',
    'Lens',
    'Anodized aluminum',
    'Sets the opening through which light enters the camera.',
    [6, -4, 31.5],
    [66, 66, 11],
    ['front'],
    [0, 0, 145]
  ),
  define(
    'bayonet',
    'Lens mount',
    'Lens',
    'Stainless steel',
    'Seats the lens assembly against the front plate of the camera.',
    [6, -4, 23.5],
    [70, 70, 5],
    ['front'],
    [0, 0, 110]
  ),
  define(
    'front',
    'Front plate',
    'Body',
    'Aluminum & leatherette',
    'Protects the body around the circular opening for the optical path.',
    [0, -5, 16.5],
    [140, 58, 9],
    ['front'],
    [0, 0, 78]
  ),
  define(
    'grip',
    'Hand grip',
    'Body',
    'Textured elastomer',
    'Provides a raised gripping surface on the front plate.',
    [-51.5, -5, 27],
    [33, 58, 12],
    ['front'],
    [-36, 0, 117]
  ),
  define(
    'top',
    'Top plate',
    'Body',
    'Brushed aluminum',
    'Carries the shutter controls, accessory shoe and viewfinder.',
    [0, 32.5, 0],
    [140, 17, 42],
    ['up'],
    [0, 51, 0]
  ),
  define(
    'bottom',
    'Base plate',
    'Body',
    'Brushed aluminum',
    'Closes the underside of the chassis and supports the tripod socket.',
    [0, -37.5, 0],
    [140, 7, 42],
    ['down'],
    [0, -56, 0]
  ),
  define(
    'dial',
    'Shutter speed dial',
    'Controls',
    'Machined aluminum',
    'Selects the exposure time for the focal-plane shutter.',
    [-30, 45.5, 1],
    [24, 9, 24],
    ['up'],
    [0, 90, 0]
  ),
  define(
    'release',
    'Shutter button',
    'Controls',
    'Anodized aluminum',
    'Triggers the shutter mechanism to capture a frame.',
    [-53, 44.5, 4],
    [14, 7, 14],
    ['up'],
    [-13, 98, 0]
  ),
  define(
    'compensation',
    'Exposure dial',
    'Controls',
    'Machined aluminum',
    'Offsets the metered exposure by a chosen number of stops.',
    [49, 44, 0],
    [20, 6, 20],
    ['up'],
    [12, 94, 0]
  ),
  define(
    'shoe',
    'Accessory shoe',
    'Controls',
    'Stainless steel',
    'Holds an external flash and connects it to the shutter controls.',
    [6, 42.5, -5],
    [18, 3, 20],
    ['up'],
    [0, 101, 0]
  ),
  define(
    'back',
    'Rear plate',
    'Body',
    'Aluminum & polymer',
    'Seals the back of the camera behind the processor board.',
    [0, -5, -18],
    [140, 58, 6],
    ['rear'],
    [0, 0, -118]
  ),
  define(
    'display',
    'Rear display',
    'Body',
    'LCD & cover glass',
    'Displays live framing and captured photographs on the back of the camera.',
    [-4, -5, -23],
    [84, 52, 4],
    ['rear'],
    [0, 0, -155]
  ),
];
export const BY_ID = Object.fromEntries(PARTS.map((p) => [p.id, p])) as Record<PartId, Part>;
