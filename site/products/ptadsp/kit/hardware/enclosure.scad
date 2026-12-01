// PTADSP node enclosure (bench kit) — parametric OpenSCAD model
// Open in OpenSCAD 2021+ (https://openscad.org), choose a part, F6 to render, File > Export STL.
// Print in ASA or PETG, 0.2 mm layers, 4 walls, 25 % infill. All units mm.
//
// Parts:  "shell"  main box with Raspberry Pi 5 standoffs and cable gland hole
//         "lid"    rear lid with gasket groove (use 2 mm EPDM cord or printed TPU)
//         "plate"  front sensor plate: thermal aperture + Camera Module 3 mount
//         "shield" louvred radiation shield for the SHT45 (print 5, stack on M3 rod)
//         "hood"   sun/rain hood that clips over the front
//         "all"    preview of the assembly
part = "all";

// ---------------- parameters ----------------
inner = [150, 110, 62];      // inside of the box (x width, y depth, z height)
wall = 3;
corner_r = 6;
pi_holes = [58, 49];         // Raspberry Pi 5 mounting pattern (M2.5)
pi_offset = [18, 18];        // Pi corner position from inner corner
standoff_h = 6;
thermal_aperture = 14;       // MLX90640 can is ~9.6 mm; Boson+ field build: 26 mm for the Ø25 Ge window
thermal_board = [26, 18];    // measure your breakout and adjust
thermal_hole_pitch = [20.3, 12.7];
cam_holes = [21, 12.5];      // Camera Module 3 (M2)
cam_aperture = 9;
gland_d = 16.5;              // M16 cable gland
$fn = 48;

module rbox(size, r) {
  hull() for (x = [r, size[0] - r], y = [r, size[1] - r]) translate([x, y, 0]) cylinder(r = r, h = size[2]);
}

module shell() {
  outer = inner + [2 * wall, 2 * wall, wall];
  difference() {
    rbox(outer, corner_r);
    translate([wall, wall, wall]) rbox([inner[0], inner[1], inner[2] + 1], corner_r - wall);
    // front opening for the sensor plate
    translate([wall + 15, -1, wall + 8]) cube([inner[0] - 30, wall + 2, inner[2] - 14]);
    // cable gland in the floor, rear
    translate([outer[0] - 30, outer[1] - 25, -1]) cylinder(d = gland_d, h = wall + 2);
    // vent for the shield wiring
    translate([outer[0] - 1 - wall, outer[1] / 2, wall + 20]) rotate([0, 90, 0]) cylinder(d = 8, h = wall + 2);
    // lid screw holes (M3 heat-set inserts, 4 corners)
    for (x = [wall + 6, outer[0] - wall - 6], y = [wall + 6, outer[1] - wall - 6])
      translate([x, y, outer[2] - 8]) cylinder(d = 4.2, h = 9);
  }
  // corner bosses for the lid inserts
  for (x = [wall + 6, inner[0] + wall - 6], y = [wall + 6, inner[1] + wall - 6])
    translate([x, y, wall]) difference() { cylinder(d = 10, h = inner[2]); translate([0, 0, inner[2] - 8]) cylinder(d = 4.2, h = 9); }
  // Pi 5 standoffs
  for (dx = [0, pi_holes[0]], dy = [0, pi_holes[1]])
    translate([wall + pi_offset[0] + dx + 3.5, wall + inner[1] - pi_offset[1] - dy - 3.5, wall])
      difference() { cylinder(d = 6, h = standoff_h); cylinder(d = 2.4, h = standoff_h + 1); }
  // plate rebate rails
  for (z = [wall + 6, wall + inner[2] - 6]) translate([wall + 12, wall, z - 1]) cube([inner[0] - 24, 3, 2]);
}

module lid() {
  outer = [inner[0] + 2 * wall, inner[1] + 2 * wall, wall];
  difference() {
    rbox(outer, corner_r);
    for (x = [wall + 6, outer[0] - wall - 6], y = [wall + 6, outer[1] - wall - 6]) translate([x, y, -1]) cylinder(d = 3.4, h = wall + 2);
    // gasket groove
    translate([wall - 1, wall - 1, wall - 1.2]) difference() {
      rbox([inner[0] + 2, inner[1] + 2, 2], corner_r - wall + 1);
      translate([2, 2, -1]) rbox([inner[0] - 2, inner[1] - 2, 4], corner_r - wall);
    }
  }
}

module plate() {
  size = [inner[0] - 28, inner[2] - 12, 3];
  difference() {
    cube(size);
    // thermal aperture (upper left) with a 1 mm recess for a protective window
    translate([size[0] * 0.3, size[1] * 0.68, -1]) cylinder(d = thermal_aperture, h = 5);
    translate([size[0] * 0.3, size[1] * 0.68, size[2] - 1]) cylinder(d = thermal_aperture + 6, h = 2);
    for (sx = [-1, 1], sy = [-1, 1])
      translate([size[0] * 0.3 + sx * thermal_hole_pitch[0] / 2, size[1] * 0.68 + sy * thermal_hole_pitch[1] / 2, -1]) cylinder(d = 2.7, h = 5);
    // camera aperture (lower right) + M2 holes
    translate([size[0] * 0.68, size[1] * 0.32, -1]) cylinder(d = cam_aperture, h = 5);
    for (sx = [-1, 1], sy = [-1, 1])
      translate([size[0] * 0.68 + sx * cam_holes[0] / 2, size[1] * 0.32 + sy * cam_holes[1] / 2 + 2.5, -1]) cylinder(d = 2.2, h = 5);
    // status LED (5 mm)
    translate([size[0] - 10, size[1] - 10, -1]) cylinder(d = 5.1, h = 5);
  }
}

module shield_plate() {
  difference() {
    cylinder(d1 = 70, d2 = 62, h = 10);
    translate([0, 0, -0.01]) cylinder(d1 = 62, d2 = 54, h = 8);
    for (a = [0, 120, 240]) rotate(a) translate([24, 0, -1]) cylinder(d = 3.4, h = 12); // M3 stacking rods
  }
}

module hood() {
  w = inner[0] + 2 * wall + 6;
  difference() {
    translate([-3, -40, 0]) cube([w, 43, 2.5]);
    translate([wall + 6, -38, -1]) cube([w - 2 * wall - 18, 10, 4]); // drip slot
  }
  for (x = [-3, w - 5.5]) translate([x, 0, -20]) cube([2.5, 3, 22]);
}

if (part == "shell") shell();
else if (part == "lid") lid();
else if (part == "plate") plate();
else if (part == "shield") shield_plate();
else if (part == "hood") hood();
else {
  color("#d9d2c3") shell();
  color("#24203d") translate([0, 0, inner[2] + wall + 0.5]) lid();
  color("#2b2559") translate([wall + 14, wall + 0.2, wall + 6]) rotate([90, 0, 0]) translate([0, 0, -3]) plate();
  color("#d9d2c3") for (i = [0:4]) translate([inner[0] + 2 * wall + 40, inner[1] / 2, i * 9]) shield_plate();
  color("#d9d2c3") translate([0, 0, inner[2] + wall + 3]) hood();
}
