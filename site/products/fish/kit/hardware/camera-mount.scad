// Fish monitor camera mount — parametric OpenSCAD model. Units mm.
// Holds a Raspberry Pi 4 and Camera Module 3 at a fixed distance from the tank glass,
// clamped to the tank rim so framing is identical in every session.
// Parts: "case" (Pi + camera box), "lid", "arm", "clamp", "all".
// Print in PETG, 0.2 mm, 4 walls, 30 % infill.
part = "all";

glass_thickness = 10;    // tank wall; the clamp fits glass_thickness ± 2 mm with the thumb screw
standoff = 300;          // camera-to-glass distance (arm length). Keep it fixed for every session.
drop = 150;              // camera height below the rim
pi = [85, 56];           // Raspberry Pi 4 board
pi_holes = [58, 49];
cam_holes = [21, 12.5];  // Camera Module 3, M2
wall = 2.5;
$fn = 40;

module case_body() {
  inner = [pi[0] + 6, pi[1] + 6, 30];
  difference() {
    cube(inner + [2 * wall, 2 * wall, wall]);
    translate([wall, wall, wall]) cube(inner + [0, 0, 1]);
    // camera window on the front face (faces the glass)
    translate([inner[0] / 2 + wall, -1, wall + 16]) rotate([-90, 0, 0]) cylinder(d = 10, h = wall + 2);
    for (sx = [-1, 1], sy = [-1, 1])
      translate([inner[0] / 2 + wall + sx * cam_holes[0] / 2, -1, wall + 16 + 2.5 + sy * cam_holes[1] / 2]) rotate([-90, 0, 0]) cylinder(d = 2.2, h = wall + 2);
    // USB-C and probe lead slot on the side
    translate([-1, wall + 8, wall + 4]) cube([wall + 2, 14, 8]);
    translate([-1, wall + 30, wall + 4]) cube([wall + 2, 8, 6]);
    // arm socket on the top-back
    translate([inner[0] / 2 + wall - 6, inner[1] + wall - 12, -1]) cube([12, 12, 4]);
    // ventilation
    for (i = [0:5]) translate([20 + i * 9, inner[1] + wall - 1, wall + 12]) cube([4, wall + 2, 14]);
  }
  for (dx = [0, pi_holes[0]], dy = [0, pi_holes[1]])
    translate([wall + 3 + 3.5 + dx, wall + 3 + 3.5 + dy, wall]) difference() { cylinder(d = 6, h = 5); cylinder(d = 2.4, h = 6); }
}

module lid() {
  difference() {
    cube([pi[0] + 6 + 2 * wall, pi[1] + 6 + 2 * wall, 2]);
    translate([(pi[0] + 6) / 2 + wall - 6, pi[1] + 6 + wall - 12, -1]) cube([12, 12, 4]);
  }
}

module arm() {
  // square tube: vertical drop then horizontal standoff
  difference() { cube([12, 12, drop]); translate([2, 2, -1]) cube([8, 8, drop + 2]); }
  translate([0, 0, drop - 12]) difference() { cube([12, standoff, 12]); translate([2, -1, 2]) cube([8, standoff + 2, 8]); }
}

module clamp() {
  gap = glass_thickness + 4;
  difference() {
    union() {
      cube([30, gap + 12, 8]);                 // top bridge over the rim
      translate([0, 0, -40]) cube([30, 6, 48]); // outside jaw
      translate([0, gap + 6, -40]) cube([30, 6, 48]); // inside jaw
      translate([9, -12, 0]) cube([12, 12, 8]);  // socket for the arm
    }
    translate([15, gap + 2, -25]) rotate([-90, 0, 0]) cylinder(d = 4.4, h = 20); // M4 thumb screw
    translate([15, gap + 9.5, -25]) rotate([-90, 0, 0]) cylinder(d = 8.1, h = 3.4, $fn = 6); // nut trap
    translate([11, -10, -1]) cube([8, 8, 10]);
  }
}

if (part == "case") case_body();
else if (part == "lid") lid();
else if (part == "arm") arm();
else if (part == "clamp") clamp();
else {
  color("#d9d2c3") case_body();
  color("#24203d") translate([0, 0, 33 + wall]) lid();
  color("#9a96a8") translate([120, 0, 0]) arm();
  color("#2b2559") translate([160, 0, 60]) clamp();
}
