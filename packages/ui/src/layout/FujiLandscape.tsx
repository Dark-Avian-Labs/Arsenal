export function FujiLandscape() {
  return (
    <div className="fuji" aria-hidden="true">
      <svg className="fuji-summit" viewBox="0 -50 1000 230">
        <defs>
          <linearGradient id="fuji-peak" x2=".85" y2=".3">
            <stop stopColor="var(--shadow)" />
            <stop offset=".7" stopColor="var(--stone)" />
            <stop offset="1" stopColor="var(--glow)" />
          </linearGradient>
          <path
            id="fuji-pine"
            d="M0 0l-4 14 2-1-6 10 5-2-8 12 6-2-8 12 12-3v6h2v-6l12 3-9-13 7 3-7-12 5 2-7-11 3 2Z"
          />
          <g id="fuji-forest">
            <use href="#fuji-pine" transform="scale(.6)" />
            <use href="#fuji-pine" transform="translate(7 10) scale(.4)" />
            <use href="#fuji-pine" transform="translate(13 -6) scale(.75)" />
            <use href="#fuji-pine" transform="translate(22 3) scale(.55)" />
            <use href="#fuji-pine" transform="translate(30 12) scale(.35)" />
          </g>
        </defs>
        <circle cx="776" cy="87" r="44" fill="var(--sun)" />
        <g fill="var(--cloud)" opacity=".53">
          <path d="M688 77l106-2 14-4 25 1 4-2 99 6zM714 83l117-2 18 2zM405 102l120-7 12 2 43-1 48 5zM832 103l78-5 38 1 52-5v7z" />
        </g>
        <path
          fill="var(--haze)"
          d="M-5000 110L-1100 99 -865 107 -752 72 -656 107 -550 84 -411 129 -340 111 -268 118 -135 69 -57 91 0 96 87 64 165 100 243 78L350 94 390 99 430 84 497 124 570 111 754 137 794 116 806 118 864 91 913 110 979 72 1000 80 1140 69 1242 107 1355 76 1475 125 1564 100 1630 115 1740 63 1877 106 1990 75 2138 94 2257 64 2400 121H5000V172H-5000Z"
        />
        <path
          fill="url(#fuji-peak)"
          d="M301 159L510 104 560 86 613 54 630 41 638 42 649 40 660 44 693 69 726 91 793 120 921 154Z"
        />
        <path
          fill="var(--shade)"
          d="M301 159L510 104 560 86 613 54 630 41 643 43 622 72 636 66 604 103 648 82 623 108 713 142Z"
        />
        <path
          fill="var(--snow)"
          d="M563 85L613 54 630 41 638 42 649 40 660 44 693 69 726 91 680 69 687 78 660 57 672 79 651 54 645 65 640 53 615 77 626 57 602 72 611 62Z"
        />
        <path
          fill="var(--ice)"
          d="M630 41l10 2-14 14-24 15 9-10-48 23 50-31zM638 51l-23 26 11-20Z"
        />
        <path
          fill="var(--far)"
          d="M-5000 110L-1160 107 -994 122 -850 91 -706 120 -550 106 -475 120 -254 98 -190 111 -98 83 0 121 158 98 220 107L302 88 391 105 462 126 554 110 617 129 684 117 765 134 813 124 900 106 1000 80 1106 105 1197 98 1360 137 1450 114 1632 131 1770 91 1874 134 2075 101 2220 119 2325 94 2540 109H5000V172H-5000Z"
        />
        <path
          fill="var(--near)"
          d="M-5000 110L-1100 93 -980 112 -870 102 -690 127 -510 95 -325 116 -127 92 0 100 131 116 240 102L361 83 481 129 520 126 632 153 739 145 816 134 905 91 924 95 1000 74 1053 85 1150 119 1284 110 1476 134 1590 109 1730 140 1896 95 2080 117 2250 90 2550 115H5000V172H-5000Z"
        />
        <g fill="var(--forest)">
          <use href="#fuji-forest" transform="translate(349 76) rotate(14)" />
          <use href="#fuji-forest" transform="translate(385 87) rotate(15) scale(.92)" />
          <use href="#fuji-forest" transform="translate(415 99) rotate(14) scale(.78)" />
          <use href="#fuji-forest" transform="translate(444 108) rotate(18) scale(.72)" />
          <use href="#fuji-forest" transform="translate(472 121) rotate(21) scale(.62)" />
          <use href="#fuji-forest" transform="translate(864 106) rotate(-13) scale(.75)" />
          <use href="#fuji-forest" transform="translate(897 91) rotate(-13)" />
          <use href="#fuji-forest" transform="translate(934 77) rotate(-13) scale(1.2)" />
          <use href="#fuji-forest" transform="translate(977 61) rotate(-13) scale(1.5)" />
        </g>
        <path
          fill="var(--forest)"
          d="M-5000 130H-1250Q-1130 98 -960 119T-600 127T-310 109T0 114Q160 146 330 98L447 124 510 149 652 167 737 159 849 125 1000 88Q1140 150 1260 134T1520 143T1830 119T2140 135T2470 120H5000V185H-5000Z"
        />
        <g fill="var(--birds)">
          <path
            d="M0 0q8 1 12 6 4-6 15-7-10 4-14 11Q9 5 0 0"
            transform="translate(462 48) rotate(-12)"
          />
          <path d="M508 37q7 1 9 4 5-4 11-3-7 2-11 7zM490 68q5-1 9 2 2-5 9-6-6 3-8 10z" />
        </g>
      </svg>

      {/* Only the lower ridges stretch to fill the viewport. */}
      <svg className="fuji-valley" viewBox="0 0 1000 700" preserveAspectRatio="none">
        <path fill="var(--ridge)" d="M0 30Q84 81 203 46C340 6 410 14 596 62S845 2 1000 39V700H0Z" />
        <g fill="var(--valley)">
          <path opacity=".095" d="M0 80C161 142 267 -2 502 75S799 46 1000 89V700H0Z" />
          <path opacity=".11" d="M0 133C164 157 186 41 445 120S821 97 1000 144V700H0Z" />
          <path opacity=".13" d="M0 190C187 180 177 97 428 176S760 145 1000 203V700H0Z" />
          <path opacity=".16" d="M0 238C158 235 214 159 436 234S760 178 1000 284V700H0Z" />
          <path opacity=".19" d="M0 299C136 272 241 217 474 301S787 225 1000 345V700H0Z" />
          <path opacity=".23" d="M0 360C197 295 316 311 503 371S799 291 1000 424V700H0Z" />
          <path opacity=".29" d="M0 421C188 359 295 361 522 449S767 359 1000 496V700H0Z" />
          <path opacity=".36" d="M0 492C182 416 333 471 503 529S781 445 1000 546V700H0Z" />
          <path opacity=".52" d="M0 575C261 474 337 591 502 608S806 522 1000 612V700H0Z" />
          <path d="M0 650C250 561 353 676 530 673S788 608 1000 666V700H0Z" />
        </g>
      </svg>
    </div>
  );
}
