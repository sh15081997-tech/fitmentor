// Which drawn movement shows an exercise: every catalog number has its own line here; names written by the AI
// that aren't in the catalog are recognised by words.
import type { MoveId } from "./moves";

const BY_MOVE: Partial<Record<MoveId, string>> = {
  // belly
  crunch: "176 174 798 175 801", crunch_legs: "778", crunch_ball: "242", crunch_decline: "183 188", crunch_seat: "3 121", crunch_kneel: "105 90 369 569 735",
  crunch_side: "172 239 449 450", heeltouch: "11", situp: "1 646 265 343 490", situp_press: "523 755 756", vup: "342 168 623", tuck: "605 387", tuck_bench: "254 596",
  revcrunch: "554 81 102 91 190 117", legraise: "578", legraise_bench: "255", flutter: "260", bicycle: "8", twist: "576 510 120 581", twist_stand: "377 679",
  chop: "704 703", pallof: "497", sidebend: "57 231 467 796", windmill: "7 78 201 363", plank_low: "508", plank_side: "621", climber: "440 812", spider: "680",
  rollout: "4 37 38 52", ball_pike: "243 758", hang_leg: "299", hang_knee: "366", vacuum: "745", hammer: "652", figure8: "351 354", slam: "482 493",
  // stretching
  ham_lie: "2 291 389 420 524", straddle: "5 6 330 409 627 764 286", quad_prone: "9 425 488", ankle: "21 503 515", figure4: "22 419 341", roll_leg_back: "23 133 261 292 504",
  arm_circles: "25 572 619", chest_open: "64 237 144 143", roll_arm: "98", calf_wall: "130 131 715 736 574", cat: "136 141 405", ham_sit: "140 601 602 597 716", ball_hug: "149 307 536",
  child: "150", neck_front: "151 338 402", lunge_back: "173 408", twist_lie: "178 415 364 336 632", overhead: "236 495 609 790 437", elbow_circles: "238", chest_back: "240 585 700",
  jumpside: "264", leg_front: "273 305", lunge_deep: "287", hip_circles: "303 717", knees_chest: "308", roll_side: "312 507", inchworm: "313", hipflexor: "331 373", knee_circles: "365",
  forearm_stretch: "371 631", roll_back: "383 406 562", roll_neck: "448", quad_side: "452", pushup_wall: "453", cobra: "461", hang: "462", knee_chest: "463", lean_table: "492 785",
  tri_stretch: "496 772 777", bridge: "502 100", quad_stand: "537 713", roll_leg_front: "538", leg_swing: "543 718", calf_sit: "589 53 228 588", shoulder_cross: "598 620", glute_sit: "599",
  shoulder_circles: "617", leg_side: "626", neck_side: "628 339 603", squat: "645 88", twist_seat: "682 768", split: "688", lateral_stretch: "720", pelvic_stand: "734", toe_touch: "737 767 813",
  superman: "753", fold_sit: "786", greatest: "814", wrist_stand: "815",
  // arms
  curl: "10 206 209 170 256 289 719 819 709 728", curl_incline: "12 319 323 324", tri_floorband: "36", curl_bar: "40 163 162 167 204 248 551 560 811", curl_spider: "41 223 681",
  dips_bench: "65 797", bench: "67 69 160 164 347 506 546 561 39 45 68 139 447 658 655 430 805", tri_body: "84 85", clean_kb: "92 17 197 350 352 469 483 489 780", curl_cable: "107 553 699 727",
  tri_lie: "113 182 187 249 413 414 429 314", tri_lie_db: "186 235 416 762 217 219", tri_over: "114 221 459 460 613 711 729 730 738 724", tri_over_cable: "110 118 138 370 649 676 773", curl_preacher: "115 432 456 521 522 552 779 820 431",
  wrist: "125 498 499 500 501 593 594 607 608 610 611 614 252", floorpress: "161 211 16 244 388 471 457", pushup: "166 532 531 530 533 514 159 534 639 340", curl_conc: "169 590 706", dips: "194 196 195 563 205",
  floorpress_bar: "258 259", curl_high: "302 491", pushup_incline: "325 327 328 329 326", curl_lie: "410 412 421 427", pushdown: "434 558 774 775 776 109", grip: "509 726", tri_kick: "582 584 697 698 771",
  curl_seat: "591 592", roller_wrist: "816 817", rdl: "733 566 567 667 743 804", 
  // legs
  balance: "30", legcurl_ball: "31", goodmorning: "33 284 285 742", pullthrough: "34 526", leg_in_cable: "35 108", squat_bar: "43 59 445 451 549 666 678 690 691 692 803 344 46",
  bridge_bar: "44", thrust: "47", lunge_bar: "50 62", split_bar: "58 464 669", squat_box: "60 95 96 97 547 677 267", stepup_bar: "61", jumpbox: "66 93 193 227 268 380 400 539", buttkick: "202 634",
  run: "70 398 399 575 348 640 441 368", rope: "94 251 570", lunge: "89 407", deadlift: "106 42 155 179 180 192 391 541 542 548 672 770", calfpress: "126 127", calf_db: "128 707", calf: "129 665", monster: "135",
  squat_goblet: "142 283 802 818", clean: "153 156 294 295 516 660 683", pull_high: "157 158 674 675", donkey: "203 282", lunge_db: "215", lunge_back_db: "225", squat_db: "232", squat_chair: "233 641",
  stepup: "234", slides: "257 511", nordic: "281 446", squat_front: "262 266 276 277", squat_jump: "263 374 564 309 642 739", jumplong: "270 722 13", snatch: "296 297 442 519 520 670 673", hyper: "298 310",
  squat_over: "300 484 494 671 345", leg_back_fours: "304", bridge_loop: "306", jerk: "346 517 684 689", rdl_one: "353", squat_pistol: "356 664", jumptuck: "367", squat_kneel: "376", skate: "379 381 629 647 622 630",
  legext: "384 643", lie_side_up: "385", legpress: "386 444", legcurl_lie: "422", squat_hack: "423 288 443", swing: "480 793", kick_back_cable: "487", bridge_ball: "505", squat_wide: "512", calf_bar: "565 695 657 705",
  jumpsplit: "579 685 644 636", legcurl_sit: "604", bridge_one: "635", deadlift_sumo: "750 751 752 550", split_db: "687", legcurl_stand: "721", stepup_knee: "741", rdl_db: "744", bulgarian: "760", squat_sissy: "800",
  seat_out: "765", seat_in: "766", snatch_kb: "200 477 479", deadlift_kb: "485",
  // shoulders
  ohp_seat: "14 26 123 349 357 396 433 587 595 24", frontraise: "15 224 271 274 278 633 625 269", ohp_kb: "18 358 473 474 782 220 731", reardelt_band: "28 116 86 171", scoop: "29 435 137", frontraise_incline: "272 49 214 747 653",
  reardelt: "51 72 73 216 218 426 555 556 583 559 650", ohp_bar: "54 696 701 725 99 663", ropes: "63", rotate_in: "111 332", row_stand: "119 87 648 616", lateral_seat: "122 612", carry: "134 355",
  cuban: "177", jerk_kb: "198 199 470 472 475 478 781", upright: "222 787 668 662", lateral: "226 335 424 468 486 518 624", ohp: "229 708 732", ohp_alt: "615 694", rotate_out: "245 246 247", facepull: "250 404", handstand: "293",
  thruster: "360", getup: "361 362", landmine: "378 638", lateral_band: "382 723", pushpress: "527 528", ohp_seat_bar: "580", ohp_band: "618", frontraise_high: "710 714", 
  // chest
  fly_lie: "27 212 185 253 466 320 321 317", bench_incline: "48 661", pullover: "80 79 275 748 807", fly_seat: "101", chestpress_cable: "103 316 702", fly_cable: "104 112 637", pushaway: "145 146 147 148 301 545 754",
  bench_decline: "181 191 659 392 806", bench_decline_db: "184", pushup_decline: "189", bench_db: "207 208 455", bench_incline_db: "290 318 322 394", squeeze: "337", chestpress_seat: "390", fly_low: "403",
  pushup_ball: "535", pushup_susp: "757", svend: "761", 
  // back
  row_db: "19 77 76 783", renegade: "20", pullup: "32 799 810 792 454 280", shrug_bar: "55 56 540 654", row_bar: "71 74 75 481 557 656 763", shrug: "124 132 230 397 436", chinup: "152 438",
  pulldown: "165 279 393 458 784 791 808 809", row_incline: "213 315 411 428 746", row_seat: "241 586 606 395 651", row_inverted: "333 334 759",
  row_high: "372 375", ropeclimb: "401 568", row_one: "465 476", pulldown_straight: "571 749", scap: "577", goodmorning_sit: "600", upright_db: "712 788 789",
  // cardio
  bike: "82 83", sled: "525", bike_back: "544", erg: "573", stairs: "693 740", walk: "769 794",
};

/** Exercises that stand better under another movement than their neighbours. */
const EXTRA: Record<number, MoveId> = {
  154: "clean", 210: "clean_kb", 311: "hyper", 795: "hyper", 359: "pull_high", 417: "neck_front", 418: "roll_neck", 408: "lunge", 513: "pushup", 529: "plank_side", 518: "lateral", 686: "snatch", 636: "jumpsplit", 429: "tri_lie", 439: "monster",
  407: "lunge", 340: "pushup", 339: "neck_side", 338: "neck_front",
};

const BY_ID = new Map<number, MoveId>();
for (const [move, ids] of Object.entries(BY_MOVE)) for (const id of (ids ?? "").match(/\d+(?=\s|$)/g) ?? []) if (!BY_ID.has(+id)) BY_ID.set(+id, move as MoveId);
for (const [id, move] of Object.entries(EXTRA)) BY_ID.set(+id, move);

export const moveById = (id: number | undefined): MoveId | null => (id ? BY_ID.get(id) ?? null : null);

// ---------------------------------------------------------------- by the Russian name

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[«»"'.,:;!?()\-–—/]/g, " ").replace(/\s+/g, " ").trim();
const has = (n: string, ...w: string[]) => w.some((x) => n.includes(x));

/** Words in order of importance: the first line whose words are all there wins. "a|b" — either of them. */
const WORDS: [string, MoveId][] = [
  ["дыхан сид|стоя", "breathe_sit"], ["дыхан", "breathe"], ["диафрагм", "breathe"], ["кегел", "kegel_sit"], ["тазов дн", "kegel_sit"], ["наклон таз", "pelvic_tilt"], ["подкручивание таз", "pelvic_tilt"], ["вакуум", "vacuum"],
  ["мфр|ролл|валик спин", "roll_back"], ["мфр|ролл икр", "roll_leg_back"], ["мфр|ролл бедр", "roll_leg_front"], ["мфр|ролл ягодиц", "roll_side"], ["мфр", "roll_back"],
  ["кошк", "cat"], ["ребенк", "child"], ["собак мордой вниз", "dog"], ["кобр", "cobra"], ["голуб", "figure4"], ["бабочк сид|растяж|стретч|поза", "butterfly"], ["бабочк", "fly_seat"],
  ["растяж|потягив квадри", "quad_stand"], ["растяж|потягив передн бедр", "quad_stand"], ["растяж|потягив задн бедр", "ham_lie"], ["растяж|потягив бицепс бедр", "ham_lie"], ["растяж икр", "calf_wall"], ["растяж голен", "calf_wall"],
  ["растяж ягодиц", "figure4"], ["растяж груд", "chest_open"], ["растяж трицепс", "tri_stretch"], ["растяж плеч", "shoulder_cross"], ["растяж приводящ", "butterfly"], ["растяж внутренн", "butterfly"], ["растяж паха", "butterfly"],
  ["растяж сгибател", "hipflexor"], ["растяж бедр", "hipflexor"], ["растяж спин", "child"], ["растяж шеи", "neck_side"], ["растяж бок", "lateral_stretch"], ["растяж предплеч", "forearm_stretch"], ["растяж", "overhead"],
  ["скручивание лежа поворот", "twist_lie"], ["вращени плеч", "shoulder_circles"], ["вращени рук", "arm_circles"], ["круг рук", "arm_circles"], ["вращени таз", "hip_circles"], ["суставн", "arm_circles"], ["разминк", "arm_circles"],
  ["шея|шеи", "neck_side"],
  ["ягодичн мост одн ног", "bridge_one"], ["мост марш", "bridge_march"], ["мост штанг", "bridge_bar"], ["мост фитбол", "bridge_ball"], ["мост резин|лент", "bridge_loop"], ["мост скам", "thrust_free"], ["лягуш", "frog"], ["мост", "bridge"],
  ["тяга таз", "thrust"], ["подъем таз", "bridge"], ["хип траст", "thrust"],
  ["ракушк|моллюск", "clam"], ["пожарн", "hydrant"], ["птиц собак", "birddog"], ["берд дог", "birddog"], ["четверен противоположн", "birddog"], ["отведени ног четверен", "donkey"], ["мах ног четверен", "donkey"], ["ягодичн мах", "donkey"],
  ["отведени ног назад", "kick_back"], ["мах ног назад", "kick_back"], ["отведени ног лежа", "lie_side_up"], ["подъем ног на боку", "lie_side_up"], ["подъем ног бок лежа", "lie_side_up"], ["отведени ног сторон", "leg_side"], ["мах ног сторон", "leg_side"],
  ["приведени", "lie_side_in"], ["разведени ног", "seat_out"], ["сведени ног", "seat_in"], ["сжатие мяч", "seat_ball"], ["ходьб резин", "monster"], ["шаг резин", "monster"], ["мах ног", "leg_swing"],
  ["болгарск", "bulgarian"], ["реверанс", "lunge_curtsy"], ["выпад сторон|боков", "lunge_side"], ["выпад назад гантел", "lunge_back_db"], ["обратн выпад гантел", "lunge_back_db"], ["выпад назад", "lunge_back"], ["обратн выпад", "lunge_back"], ["выпад штанг", "lunge_bar"], ["выпад прыж", "jumpsplit"], ["выпад гантел", "lunge_db"], ["выпад", "lunge"],
  ["зашагив|степ колен", "stepup_knee"], ["зашагив", "stepup"], ["стульчик", "wallsit"], ["присед стен", "wallsit"], ["присед стул|скам", "squat_chair"], ["присед плие|сумо", "squat_wide"], ["плие", "squat_wide"], ["присед кубк|гобл|гир", "squat_goblet"], ["присед гантел", "squat_db"], ["фронтальн присед", "squat_front"],
  ["гакк", "squat_hack"], ["присед прыж|выпрыг", "squat_jump"], ["присед пистолет|одн ног", "squat_pistol"], ["присед штанг|смит", "squat_bar"], ["присед", "squat"], ["выпрыг", "squat_jump"],
  ["румынск одн ног", "rdl_one"], ["румынск гантел", "rdl_db"], ["румынск", "rdl"], ["мертв тяг", "rdl"], ["становая сумо", "deadlift_sumo"], ["становая гир|гантел", "deadlift_kb"], ["становая", "deadlift"], ["доброе утро", "goodmorning"], ["мах гир", "swing"], ["свинг", "swing"], ["наклон таз назад", "hinge_free"],
  ["французск стоя|сид", "tri_over"], ["французск", "tri_lie_db"], ["жим ног", "legpress"], ["разгибани ног", "legext"], ["сгибани ног сид", "legcurl_sit"], ["сгибани ног фитбол", "legcurl_ball"], ["сгибани ног", "legcurl_lie"], ["носк|икр сид", "calf_sit"], ["носк|икр гантел", "calf_db"], ["носк", "calf"], ["икр", "calf"],
  ["гиперэкст", "hyper"], ["супермен", "superman"], ["лодочк", "superman"],
  ["подтягив обратн", "chinup"], ["подтягив австрал|горизонт", "row_inverted"], ["австралийск", "row_inverted"], ["подтягив", "pullup"], ["вис ног|колен", "hang_leg"], ["вис", "hang"], ["тяга верхн", "pulldown"], ["тяга вертикал", "pulldown"], ["тяга прям рук", "pulldown_straight"], ["тяга лиц", "facepull"], ["тяга подбород", "upright"],
  ["тяга резин|эспандер|лент", "row_band"], ["тяга горизонтал", "row_seat"], ["тяга нижн|блок", "row_seat"], ["тяга гантел одн", "row_one"], ["тяга гантел наклон", "row_db"], ["тяга гантел", "row_db"], ["тяга штанг", "row_bar"], ["тяга гир", "row_db"], ["тяга", "row_db"],
  ["пуловер", "pullover"], ["шраг", "shrug"],
  ["отжим стен", "pushup_wall"], ["отжим колен", "pushup_knee"], ["отжим обратн", "dips_bench"], ["отжим брусь", "dips"], ["отжим скам|опор|стол|возвыш", "pushup_incline"], ["отжим ног на", "pushup_decline"], ["отжим", "pushup"], ["брусь", "dips"],
  ["жим гантел наклонн", "bench_incline_db"], ["жим наклонн", "bench_incline"], ["жим гантел пол", "floorpress"], ["жим пол", "floorpress"], ["жим гантел сид", "ohp_seat"], ["жим гантел стоя", "ohp"], ["жим гантел плеч|верх|над голов", "ohp"], ["арнольд", "ohp_seat"], ["армейск", "ohp_bar"], ["жим штанг стоя", "ohp_bar"], ["жим плеч|над голов", "ohp"],
  ["жим резин|эспандер|лент груд", "chestpress_band"], ["жим гантел", "bench_db"], ["жим гир", "ohp_kb"], ["жим тренаж", "chestpress_seat"], ["жим груд сид", "chestpress_seat"], ["жим", "bench"], ["кроссовер", "fly_cable"], ["сведени рук", "fly_seat"], ["разведени лежа", "fly_lie"], ["разводк лежа", "fly_lie"], ["разведени наклон", "reardelt"], ["разведени резин|лент|эспандер", "reardelt_band"], ["разведени сторон", "lateral"], ["разведени", "fly_lie"],
  ["мах наклон", "reardelt"], ["мах сторон", "lateral"], ["подъем гантел сторон", "lateral"], ["подъем рук сторон", "lateral"], ["подъем гантел перед", "frontraise"], ["подъем рук перед", "frontraise"], ["мах гантел", "lateral"], ["ротаци", "rotate_out"],
  ["молот", "curl"], ["концентрир", "curl_conc"], ["скотт", "curl_preacher"], ["бицепс штанг", "curl_bar"], ["бицепс блок", "curl_cable"], ["бицепс", "curl"], ["сгибани рук", "curl"], ["разгибани рук блок", "pushdown"], ["разгибани рук наклон", "tri_kick"], ["разгибани рук голов", "tri_over"], ["трицепс блок", "pushdown"], ["разгибани рук", "tri_over"], ["трицепс", "tri_over"], ["запяст", "wrist"], ["предплеч", "wrist"],
  ["боков планк колен", "plank_side_knee"], ["боков планк", "plank_side"], ["планк колен", "plank_knee"], ["планк", "plank_low"], ["мертв жук", "deadbug"], ["жук", "deadbug"], ["скалолаз", "climber"], ["альпинист", "climber"], ["велосипед лежа|пресс", "bicycle"], ["русск|скручив поворот", "twist"], ["твист", "twist"], ["обратн скручив", "revcrunch"], ["скручив блок", "crunch_kneel"], ["скручив кос|диагон", "crunch_side"], ["скручив фитбол", "crunch_ball"], ["скручив", "crunch"], ["подъем корпус", "situp"], ["ножниц", "flutter"], ["подъем ног лежа", "legraise"], ["подъем колен вис", "hang_knee"], ["подъем ног", "legraise"], ["скольжени пят", "legslide"], ["уголок", "tuck"], ["складк", "vup"], ["ролик", "rollout"], ["паллоф", "pallof"], ["дровосек", "chop"], ["наклон сторон", "sidebend"], ["ягодичн", "donkey"], ["пресс", "crunch"],
  ["берпи", "burpee"], ["джек|звездоч", "jack"], ["джампинг", "jack"], ["скакалк", "rope"], ["прыж тумб|ящик|короб", "jumpbox"], ["прыж длин", "jumplong"], ["прыж", "squat_jump"], ["захлест", "buttkick"], ["конькобеж", "skate"], ["бег", "run"], ["ходьб", "walk"], ["прогул", "walk"], ["орбит|эллип", "stairs"], ["лестниц|степпер", "stairs"], ["велотрен|велосипед", "bike"], ["греб", "erg"], ["канат", "ropes"], ["мяч бросок", "slam"], ["толчок", "jerk"], ["рывок", "snatch"], ["взяти", "clean"], ["трастер", "thruster"], ["фермер", "carry"], ["равновес|баланс", "balance"], ["наклон вперед", "toe_touch"], ["наклон", "toe_touch"],
];
const RULES = WORDS.map(([w, move]) => ({ move, all: w.split(" ").map((x) => x.split("|")) }));

/** A movement for a name that isn't in the catalog; null when no words are known. */
export function moveByName(name: string): MoveId | null {
  const n = norm(name);
  return RULES.find((r) => r.all.every((any) => has(n, ...any)))?.move ?? null;
}
