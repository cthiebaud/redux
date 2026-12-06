\version "2.26.0"

#(set-global-staff-size 16)

% Not autoloaded in LilyPond's Guile sandbox; needed below by os-tag's
% /etc/os-release read (tagline, in \header).
#(use-modules (ice-9 rdelim))

% Set by build-web-svg.sh to render one continuous page for the web
% instead of paginated PDF. Details: bateau.claude.md "web-svg".
#(define web-svg (if (defined? 'web-svg) web-svg #f))
#(define web-svg-height (if (defined? 'web-svg-height) web-svg-height 2000))
webPageBreak = #(if web-svg #{ #} #{ \pageBreak #})

% The poem alternates between two performers verse by verse (not
% quatrain by quatrain): one speaks the even verses, the other the odd.
#(define oddVoiceColor  (rgb-color 0.0 0.439 0.722)) % Spanish blue
#(define evenVoiceColor (rgb-color 0.133 0.545 0.133)) % Forest Green
#(define footnoteColor  (rgb-color 0.5 0.5 0.5)) % grey

% The sustained/moving top-note thread running through accordsI and
% outroAccordsVoice (a high-D pedal in Intro/Vamp/Outro that becomes a
% real melodic line in Sequence/Climax) -- colored since most of it is
% whole/half notes, which have no stem to otherwise set it apart from
% the rest of the chord. Details: bateau.claude.md "accordsI top/inner
% split".
#(define melodyVoiceColor (rgb-color 0.6 0.1 0.1)) % dark red / maroon

% Extends the default tagline ("LilyPond vX.Y.Z") with the OS actually
% running it, read live from /etc/os-release at compile time rather
% than hardcoded -- so it's automatically right for whatever image
% built this (currently docker/Dockerfile's Debian 13/trixie) without
% needing to stay in sync by hand, and just falls back to the plain
% LilyPond-only tagline on any other OS (e.g. native macOS) where that
% file doesn't exist. Details: bateau.claude.md "tagline".
#(define (os-release-field key)
   (define (line-value line)
     (let ((prefix (string-append key "=")))
       (and (>= (string-length line) (string-length prefix))
            (string=? (substring line 0 (string-length prefix)) prefix)
            (let* ((raw (substring line (string-length prefix)))
                   (len (string-length raw)))
              (if (and (> len 1)
                       (char=? (string-ref raw 0) #\")
                       (char=? (string-ref raw (- len 1)) #\"))
                  (substring raw 1 (- len 1))
                  raw)))))
   (and (file-exists? "/etc/os-release")
        (call-with-input-file "/etc/os-release"
          (lambda (port)
            (let loop ()
              (let ((line (read-line port)))
                (if (eof-object? line)
                    #f
                    (or (line-value line) (loop)))))))))

#(define (os-tag)
   (let ((version  (os-release-field "DEBIAN_VERSION_FULL"))
         (codename (os-release-field "VERSION_CODENAME")))
     (and version codename (format #f "Debian ~a (~a)" version codename))))

\paper {
  paper-height = #(if web-svg (* web-svg-height mm) (* 280 mm))
  top-margin = 1.2\mm
  bottom-margin = 1.8\mm

  property-defaults.fonts.serif      = "Nimbus Sans"      % default text
  property-defaults.fonts.sans       = "Nimbus Sans"
  property-defaults.fonts.typewriter = "Nimbus Mono PS"

  % No rule above the footnotes ([1], [2]) in print -- their
  % superscript marker is cue enough, so \null draws nothing at all.
  % The web-SVG build (web-svg, defined above) is the one exception:
  % tasks.py's crop_web_svg() locates the footer at build time by
  % finding this exact line (a plain horizontal rule starting at
  % x=0), so that build still needs it -- drawn with alpha 0 so it's
  % invisible regardless of the page's background. (Not used for
  % print: the PostScript/PDF backend's setcolor silently drops alpha
  % and would render this fully opaque black -- see scm/lily/output-ps.scm.)
  footnote-separator-markup = #(if web-svg
    #{ \markup \with-color #(rgb-color 0 0 0 0)
         \fill-line { \override #'(span-factor . 1/2) \draw-hline } #}
    #{ \markup \null #})

  page-breaking = #ly:minimal-breaking
  % Was 1.8; nudged down to fit the Outro back onto page 3 instead of
  % spilling to a near-empty page 4 after the Sequence section grew by
  % a bar (the chord-substitution-then-revert edits). 1.5 keeps a
  % safety margin below the ~1.6 threshold found on the Docker-built
  % engine (page-breaking = ly:minimal-breaking is known to be
  % sensitive to small height changes -- see build-web-svg.sh).
  system-system-spacing.padding = #1.5
  % Ragged for the web build, else system spacing stretches to fill
  % the oversized page. Details: bateau.claude.md "web-svg".
  ragged-bottom = #f % #(if web-svg #t #f)
  ragged-last = #(if web-svg #t #f)
  last-bottom-spacing = #(if web-svg
                           '((basic-distance . 1)
                             (minimum-distance . 0)
                             (padding . 3)
                             (stretchability . 0))
                           '((basic-distance . 1)
                             (minimum-distance . 0)
                             (padding . 3)
                             (stretchability . 30)))
}

\header {
  title = "Le Bateau ivre"
  poet = "Poème d’Arthur Rimbaud"
  composer = "Musique de Christophe Thiebaud"
  copyright = \markup \small {
    \center-column {
      "© 2026 Christophe Thiebaud. Tous droits réservés."
      "Déposé à la SACEM · ISWC T-305.593.089-3"
    }
  }
  % Same look as LilyPond's own default tagline (ly/titling-init.ly),
  % just with the OS appended when os-tag finds one and sized to match
  % the copyright block's \small above it.
  tagline = \markup \small
    \pad-to-box #'(0 . 0) #'(0 . 3)
    \with-url "https://lilypond.org"
    #(let ((os (os-tag)))
       (if os
           (format #f "LilyPond v~a on ~a" (lilypond-version) os)
           (format #f "LilyPond v~a" (lilypond-version))))
}

% Shared look for every section header: used by both the sung score
% (via \sectionLine below) and the poem continuation, which calls this
% by name in bateau_lyrics.ily. Details: bateau.claude.md "sectionLineMarkup".
sectionLineMarkup =
#(define-markup-command (sectionLineMarkup layout props text) (markup?)
   (interpret-markup layout props
     #{
       \markup \column {
         \vspace #1
        % \override (not \fontsize, additive) sets the same absolute
        % font-size whether a SectionLabel grob is rendering this or not.
        \override #'(font-size . 1.5)
        #text
       }
     #}))

sectionLine = #(define-music-function (text) (markup?)
  #{ \sectionLabel \markup \sectionLineMarkup #text #})

% Aligns to the same margins as the poem continuation's \fill-line
% columns, and colors by performer (hardcoded per column). Details:
% bateau.claude.md "offsetLeft / offsetRight".
offsetLeft =
#(define-music-function () ()
   #{
     \once \override LyricText.after-line-breaking =
       #(lambda (grob)
          (let* ((sys  (ly:grob-system grob))
                 (left (car (ly:grob-extent grob sys X))))
            (ly:grob-translate-axis! grob (- 0 left) X)))
     \once \override LyricText.color = #oddVoiceColor
   #})

% Fixed constant, not a live lookup of the system's extent -- that
% would be self-referential from inside this same callback.
offsetRight =
#(define-music-function () ()
   #{
     \once \override LyricText.after-line-breaking =
       #(lambda (grob)
          (let* ((sys   (ly:grob-system grob))
                 (right (cdr (ly:grob-extent grob sys X))))
            (ly:grob-translate-axis! grob (- 128.0374 right) X)))
     \once \override LyricText.color = #evenVoiceColor
   #})

% A quatrain's circled number only ever prefixes its first left-column
% line, not the other one (e.g. "① Comme..." / "Des Peaux-Rouges...");
% as plain text that left "Comme" and "Des" starting at different X
% (the number's own width pushed "Comme" over). \verseNumber instead
% reports a reserved X-extent of (0 . 0) for the number -- so it
% doesn't count towards the LyricText's width at all -- while still
% drawing its ink translated further left, hanging in the margin.
% offsetLeft's existing left-align-to-0 callback then aligns on the
% verse text alone (since the number already measures as zero-width),
% putting "Comme" and "Des" at the same X without adding any new
% footprint on non-numbered lines -- unlike an earlier version of this
% that reserved a same-width empty box there too, which inflated every
% such line's measured width and threw off line breaking further into
% the piece (e.g. the Intro system). Used by both \offsetLeft
% (quatrains 1-9) and the poem continuation's \fill-line columns
% (quatrains 10-25). Details: bateau.claude.md "verseNumber".
#(define verse-number-hang-offset -3.0)

verseNumber = #(define-markup-command (verseNumber layout props symbol) (markup?)
  (interpret-markup layout props
    #{
      \markup \with-dimensions #'(0 . 0) #'(0 . 1)
        \translate #(cons verse-number-hang-offset 0) #symbol
    #}))

% ChordName's own default after-line-breaking callback (the one we call
% first, below, to preserve its begin-of-line-visible/suicide behavior)
% was renamed between 2.26 and the 2.27 development series: 2.26 has
% ly:chord-name::after-line-breaking; 2.27+ folded that logic into the
% generic item::enforce-musical-break-visibility instead (see
% scm/lily/define-grobs.scm's ChordName entry in each version). Picked
% at load time so this file works on both. Details: bateau.claude.md
% "chordNameBelow".
#(define chord-name-after-line-breaking
   (if (defined? 'ly:chord-name::after-line-breaking)
       ly:chord-name::after-line-breaking
       item::enforce-musical-break-visibility))

% Positions the chord-name row below the staff (alignBelowContext, set
% at context creation) and nudges it with nonstaff-relatedstaff-spacing,
% X-offset and extra-offset. Details: bateau.claude.md "chordNameBelow".
chordNameBelow = #(define-music-function () ()
  #{
     \override ChordNames.VerticalAxisGroup.nonstaff-relatedstaff-spacing =
       #'((basic-distance . 7) (minimum-distance . 7) (padding . 0) (stretchability . 0))
    \override ChordName.X-offset = #4.8
    \override ChordName.after-line-breaking =
      #(lambda (grob)
         (chord-name-after-line-breaking grob)
         (let* ((text   (ly:text-interface::print grob))
                (y-ext  (ly:stencil-extent text Y))
                (height (- (cdr y-ext) (car y-ext)))
                (dy     1.5))
           (ly:grob-set-property! grob 'extra-offset (cons 0 dy))))
  #})

% LilyPond drops the natural 9 from "Ab7(9,#11)" since a higher
% altered step (#11) suppresses it (chord-ignatzek-names.scm) --
% an exception forces it back in.
chExceptionMusic = {
  <aes c' ees' ges' bes' d''>1-\markup { \super \concat { "7 9 " \sharp "11" } }
}
chExceptions = #(append
  (sequential-music-to-chord-exceptions chExceptionMusic #t)
  ignatzekExceptions)

% Fret diagrams (guitar chord boxes). Horizontal push scales with the
% associated chord name's width, so it clears the name regardless of
% how long it is; exact width comes from fret_diagram_offsets.scm
% (generated by measure_chord_widths.py) when available, else a
% plain-text estimate. Details: bateau.claude.md "fret-diagram offsets".
% Inlined from build/fret_diagram_offsets.scm (generated by
% measure_chord_widths.py) so this file has no external dependencies.
#(define fret-diagram-offsets
   '(
     ("reSept" . 12.8952)
     ("solSeptReBasse" . 15.6660)
     ("doNeufReBasse" . 15.4959)
     ("solMineurSept" . 15.2338)
     ("doSeptNeufDieze" . 15.2347)
     ("faQuinteAugm" . 15.0990)
     ("siSeptMaj" . 11.7384)
     ("miMinSeptQuinteDimNeufDieze" . 18.7943)
     ("laSeptNeufBemol" . 15.1072)
     ("laBemolSeptQuinteDim" . 16.2683)
     ("solSept" . 13.0653)
     ("solMinNeuf" . 15.2338)
     ("doSeptNeufDiezeQuinteAugm" . 21.6562)
     ("faQuinteAugmBis" . 16.6176)
     ("siSeptMajQuinteAugm" . 16.4302)
     ("miMinSeptQuinteDimNeufBemol" . 19.6153)
     ("miSeptSusQuatreQuinteDimNeufBemol" . 21.8567)
     ("miSeptNeufBemolAddTreize" . 20.7077)
     ("laSeptSusQuatre" . 17.1775)
     ("laSept" . 12.7675)
     ("laBemolNeufOnze" . 17.2888)
     ("solNeuf" . 13.0653)
     ("doSusQuatreNeufReBasse" . 17.3050)
     ("reMajeur" . 11.8817)
     ("siBemolFaBasse" . 15.2198)
     ("siMineur" . 13.9143)
     ("laMajeur" . 11.7384)
   ))

#(define-markup-command
  (fret-diag layout props key name chord)
  (string? markup? markup?) (
    let* ((measured (assoc-ref fret-diagram-offsets key))
          (push
           (or measured
               (+ 10 (interval-length
                      (ly:stencil-extent
                       (interpret-markup layout props
                         (markup #:override '(font-size . 1.5) name))
                       X))))))
      (interpret-markup layout props #{
        \markup {
          \hspace #push
          % Pushed down to clear the chord-name row above (chordNameBelow
          % doesn't know about this markup).
          \translate #(cons 0 -1.5)
          \override #'(fret-diagram-details . ((number-type . roman-lower) (finger-code . in-dot) (barre-type . straight))) {
            \fret-diagram-terse #chord
          }
        }
      #})
  )
)

% One-off for a chord whose dropped-D string (6) is played as a natural
% harmonic (7th-fret) rather than fretted or muted -- \fret-diagram-terse
% has no dot-shape option, so that dot is a \polygon diamond, drawn
% separately and \combine-d with a \fret-diagram-verbose for the rest
% (string 6 omitted from marking-list, left blank for the overlay).
% \combine doesn't share \fret-diagram-verbose's internal alignment
% shift, so the diamond's offset was found by rendering a reference dot
% at the same spot and matching pixel position against it -- it isn't
% derived from the fret-diagram-details below and will need re-matching
% if those details (size, finger-code, dot-position) ever change.
#(define-markup-command
  (fret-diag-harmonic layout props key name marking-list)
  (string? markup? pair?) (
    let* ((measured (assoc-ref fret-diagram-offsets key))
          (push
           (or measured
               (+ 10 (interval-length
                      (ly:stencil-extent
                       (interpret-markup layout props
                         (markup #:override '(font-size . 1.5) name))
                       X))))))
      (interpret-markup layout props #{
        \markup {
          \hspace #push
          \translate #(cons 0 -1.5)
          \override #'(fret-diagram-details . ((number-type . roman-lower) (finger-code . in-dot) (barre-type . straight))) {
            \combine
            \fret-diagram-verbose #marking-list
            \translate #(cons -2 -1.525)
            \override #'(filled . #f)
            \override #'(thickness . 1.2)
            \polygon #'((0 . 0.425) (0.425 . 0) (0 . -0.425) (-0.425 . 0))
          }
        }
      #})
  )
)

reSept                      = \markup \fret-diag "reSept" "D7" "o;x;4-2;5-4;3-1;x;"
solSeptReBasse              = \markup \fret-diag "solSeptReBasse" "G7/D" "o;x;3-1;4-4;3-2;x;"
doNeufReBasse               = \markup \fret-diag "doNeufReBasse" "C7/D" "o;x;2-1;3-3;3-4;x;"

solMineurSept               = \markup \fret-diag "solMineurSept" "Gm7" "5-3;x;3-1-(;3-1;3-1-);x;"
doSeptNeufDieze             = \markup \fret-diag "doSeptNeufDieze" "C7#9" "x;3-2;2-1;3-3;4-4;x;"
faQuinteAugm                = \markup \fret-diag "faQuinteAugm" "F7#5" "3-3;x;x;2-1;2-2;o;"
siSeptMaj                   = \markup \fret-diag "siSeptMaj" "Bb7+" "x;1-1;x;2-3;3-4;1-2;"
miMinSeptQuinteDimNeufDieze = \markup \fret-diag "miMinSeptQuinteDimNeufDieze" "Em7b5,9" "2-1;x;x;3-3;3-4;2-2;"
laSeptNeufBemol             = \markup \fret-diag "laSeptNeufBemol" "A7b9" "x;o;x;3-2;2-3;3-4;"
laBemolSeptQuinteDim        = \markup \fret-diag "laBemolSeptQuinteDim" "Ab7b5" "6-3;x;o;5-2;7-4;4-1;"
solSept                     = \markup \fret-diag "solSept" "G9" "5-2;x;o;4-1;6-4;5-3;"

solMinNeuf                  = \markup \fret-diag "solMinNeuf" "Gm9" "5-2;x;o;3-1;6-4;5-3;"
doSeptNeufDiezeQuinteAugm   = \markup \fret-diag "doSeptNeufDiezeQuinteAugm" "C7#9b13" "x;3-2;2-1;3-3;4-4-(;4-4-);"
faQuinteAugmBis             = \markup \fret-diag "faQuinteAugmBis" "F7#5,9" "3-2;x;2-1-(;2-1;2-1-);3-3;"
siSeptMajQuinteAugm         = \markup \fret-diag "siSeptMajQuinteAugm" "Bb7#5" "x;1-1;x;2-2;3-4;2-3;"
miMinSeptQuinteDimNeufBemol = \markup \fret-diag "miMinSeptQuinteDimNeufBemol" "Em7b5b9" "2-3;1-2;o;o;3-4;1-1;"
miSeptSusQuatreQuinteDimNeufBemol = \markup \fret-diag-harmonic "miSeptSusQuatreQuinteDimNeufBemol" "E7sus4b5b9" #'(
  (place-fret 5 7 2)
  (place-fret 4 8 3)
  (place-fret 3 9 4)
  (place-fret 2 6 1)
  (mute 1)
)
miSeptNeufBemolAddTreize    = \markup \fret-diag "miSeptNeufBemolAddTreize" "E7b9add13" "2-2;x;o;1-1;2-3;1-1;"
miBemolAddNeufNapolitaineSixQuatreSurMi = \markup \fret-diag "miBemolAddNeufNapolitaineSixQuatreSurMi" "Eb(add9)/Bb/E" "x;1-1;5-4;3-2;4-3;1-1;"
laSeptSusQuatre             = \markup \fret-diag "laSeptSusQuatre" "A7sus4" "x;o;5-3;x;3-1;o;"
laSept                      = \markup \fret-diag "laSept" "A7" "x;o;5-3;6-4;3-1;o;"
laBemolNeufOnze             = \markup \fret-diag "laBemolNeufOnze" "Ab7,9,#11" "6-4;3-1-(;4-2;3-1;3-1-);x;"
solNeuf                     = \markup \fret-diag "solNeuf" "G9" "5-4;2-1-(;3-2;2-1-);3-3;x;"
doSusQuatreNeufReBasse      = \markup \fret-diag "doSusQuatreNeufReBasse" "C9sus4" "x;3-1-(;3-1;3-1;3-1-);x;"

reMajeur                    = \markup \fret-diag "reMajeur" "D" "o;5-1;4-3;2-1;3-2;x;"
siBemolFaBasse              = \markup \fret-diag "siBemolFaBasse" "Bb/F" "3-1;x;3-2;3-1;3-2;x;"
siMineur                    = \markup \fret-diag "siMineur" "Bm" "x;2-1;4-3;4-3;3-2;x;"
laMajeur                    = \markup \fret-diag "laMajeur" "A" "x;o;2-3;2-3;2-4;o;"
reMajeurDeux                = \markup \fret-diag "reMajeurDeux" "D" "o;o;o;2-1;3-3;2-2;"

% Lyrics for quatrains 1-9 (sung) and the plain-verse continuation for
% quatrains 10-25 are generated from bateau_ivre.yaml -- see
% generate_lyrics.py. Re-run it after editing the yaml, before compiling.
% Inlined below from build/bateau_lyrics.ily so this file is self-contained.

% VAMP
textOne = \lyricmode {
  \offsetLeft \markup \concat { \verseNumber "①" "Comme je descendais des Fleuves impassibles," }
  \offsetRight "Je ne me sentis plus guidé par les haleurs :"
} textOneAndAHalf = \lyricmode {
  \offsetLeft "Des Peaux-Rouges criards les avaient pris pour cibles,"
  \offsetRight "Les ayant cloués nus aux poteaux de couleurs"
}

% SEQUENCE
textTwoThreeFourFive = \lyricmode {
  \offsetLeft \markup \concat { \verseNumber "②" "J’étais insoucieux de tous les équipages," }
  \offsetRight "Porteur de blés flamands ou de cotons anglais."
  \offsetLeft "Quand avec mes haleurs ont fini ces tapages,"
  \offsetRight "Les Fleuves m’ont laissé descendre où je voulais."

  \offsetLeft \markup \concat { \verseNumber "③" "Dans les clapotements furieux des marées," }
  \offsetRight "Moi, l’autre hiver, plus sourd que les cerveaux d’enfants,"
  \offsetLeft "Je courus ! Et les Péninsules démarrées"
  \offsetRight "N’ont pas subi tohu-bohus plus triomphants."

  \offsetLeft \markup \concat { \verseNumber "④" "La tempête a béni mes éveils maritimes." }
  \offsetRight "Plus léger qu’un bouchon j’ai dansé sur les flots"
  \offsetLeft "Qu’on appelle rouleurs éternels de victimes,"
  \offsetRight "Dix nuits, sans regretter l’œil niais des falots !"

  \offsetLeft \markup \concat { \verseNumber "⑤" "Plus douce qu’aux enfants la chair des pommes sures," }
  \offsetRight "L’eau verte pénétra ma coque de sapin"
  \offsetLeft "Et des taches de vins bleus et des vomissures"
  \offsetRight "Me lava, dispersant gouvernail et grappin." " "
}

% CLIMAX
textSix = \lyricmode {
  \offsetLeft \markup \concat { \verseNumber "⑥" "Et dès lors, je me suis baigné dans le Poème " }
  \offsetRight "De la Mer, infusé d’astres, et lactescent, "
} textSixAndAHalf = \lyricmode {
  \offsetLeft "Dévorant les azurs verts ; où, flottaison blême "
  \offsetRight "Et ravie, un noyé pensif parfois descend ; "
} textSeven=  \lyricmode {
  \offsetLeft \markup \concat { \verseNumber "⑦" "Où, teignant tout à coup les bleuités, délires " }
  \offsetRight "Et rythmes lents sous les rutilements du jour, "
  \offsetLeft "Plus fortes que l’alcool, plus vastes que nos lyres, "
  \offsetRight "Fermentent les rousseurs amères de l’amour ! "
}

% RE-VAMP
textHeight =  \lyricmode {
  \offsetLeft \markup \concat { \verseNumber "⑧" "Je sais les cieux crevant en éclairs, et les trombes " }
  \offsetRight "Et les ressacs, et les courants : je sais le soir, "
  \offsetLeft "L’Aube exaltée ainsi qu’un peuple de colombes, "
  \offsetRight "Et j’ai vu quelquefois ce que l’homme a cru voir ! "
} textNine = \lyricmode {
  \offsetLeft \markup \concat { \verseNumber "⑨" "J’ai vu le soleil bas, taché d’horreurs mystiques, " }
  \offsetRight "Illuminant de longs figements violets, "
} textNineAndAHalf = \lyricmode {
  \offsetLeft "Pareils à des acteurs de drames très antiques "
  \offsetRight "Les flots roulant au loin leurs frissons de volets ! "
}

%%%%%%%%%%%%%%%%%%%%%%%

% intro

introBasse = {
  \voiceTwo
  | d'4. d'8~d'2
  \noBreak
  | g4.  c'8~c'2
  \noBreak
  | d'4. d'8~d'2
  \noBreak
  | g4.  c'8~c'2
}

% Split in two (Top = the sustained high-D pedal that runs through the
% whole piece as its own thread; Inner = the remaining chord tones)
% rather than one flat chord, so that thread is visible in the score,
% not just inferred from stacked noteheads. Details: bateau.claude.md
% "accordsI top/inner split".
intro = {
  \voiceOne
  | <fis' c'' d''>4. <fis' c'' d''>8~<fis' c'' d''>2
  | <f'   b'  d''>4. <f'   bes' d''>8~<f'   bes' d''>2
  | <fis' c'' d''>4. <fis' c'' d''>8~<fis' c'' d''>2
  | <f'   b'  d''>4. <f'   bes' d''>8~<f'   bes' d''>2
}

introLeadGuitar = {
  \voiceOne
  | f''8. d''16~ d''2 g''16 f''16 g''16 a''16
  | f''8. d''16~ d''2.
  | f''8. d''16~ d''2 g''16 f''16 g''16 a''16
  | \acciaccatura f''8 g''8 f''16 d''16~ d''4 r16 a'16 d''16 a''16 g''16 f''16 d''16 c''16
}

% bottleneck guitar, echoing the lead with portamento
introEcho = {
  | r4. f''8.\glissando d''4..
  | r4. f''8.\glissando d''4..
  | r4. f''8.\glissando d''4..
  | r1
}

introChordNames = \chordmode {
  | d1:7
  | g4.:7  c4.:9sus4 s4
  | d1:7
  | g4.:7  c4.:9sus4 s4
}

% vamp

vampBasse = {
  \voiceTwo
  | d1_\reSept
  | d1
}

vamp = {
  \voiceOne
  | <fis' c'' d''>1
  | <f'   b' d''~>2 <e' bes' d''>2
}

% Reused for both the x2 and x4 Vamp -- same chords as vampBasse/vamp.
vampChordNames = \chordmode {
  | d1:7
  | g2:7/d  c:7/d
}

% Upper melody for the 2nd Vamp only (transcribed from vamp_riff.mid),
% covering its first 4 of 6 printed bars -- the rest come from
% \repeat volta 2 \vamp. Written an octave high, like introLeadGuitar,
% for pieceMusic's outer \transpose. Details: bateau.claude.md "vampRiff".
vampRiff = {
  r4 c''8-. [d'16 c''16-.~] c''16 d'16 c''8-. c''16 (d''16) d''8 |
  r4 c''8-. [d'16 c''16-.~] c''16 b'16 a'8 g'16 \acciaccatura f'16 fis'16 d'8 |
  r4 c''8-. [d'16 c''16-.~] c''16 d'16 c''8-. c''16 (d''16) d''8 |
  r8 f''     d''16 c''16 a'16 gis'16 g'16 f'16 d'16 c'16 a16 f8.
}

% sequence

sequenceTop = {
  \voiceOne
  | d''1    (
  | dis''      )(
  | e''        )(
  | f''        )(
  | fis''      )(
  | g''        )(
  | aes''      )(
  | a''        )
  %
  | a''1    (
  | aes''      )(
  | g''        )(
  | fis''      )(
  | f''1       )(
  | e''2.      )( d''4 )(
  | d''1       )(
  | d''2       )( d''2 )
}

sequenceInner = {
  \voiceThree
  | <f'    bes'           >1
  | <e'    bes'           >
  | <a'    cis''          >
  | <a'    d''            >
  | <bes'  d''            >
  | <bes'  cis''          >
  | <ges'  c''   eeses''  >
  | <f'    b'    d''      >
  %
  | <d'    bes'  f''      >1
  | <e'    bes'  dis''    >
  | <e''    a'    cis''    >
  | <a'    d''            >
  | <<
    \new Voice {
      \voiceTwo
      d''1
      \voiceThree
      | d''2_( cis'')
    }
    \new Voice {
      \voiceTwo
       <a' bes'>1
      | <g' a'>1
    }
  >>
  | <c'    ges'  bes'     >1
  | <b     f'    a'       >2 <f' bes'> 
}

% sequence

sequenceBasse = {
  \voiceTwo
  | g1_\solMineurSept
  | c'1_\doSeptNeufDieze
  \break
  | f1_\faQuinteAugm
  | bes1_\siSeptMaj
  \break
  | e1_\miMinSeptQuinteDimNeufDieze
  | a1_\laSeptNeufBemol
  \break
  | as1_\laBemolSeptQuinteDim
  | g1_\solSept
  \break
  | << \tag #'score { g1_\solMinNeuf } \tag #'midi { g'1 } >>
  | c'1_\doSeptNeufDiezeQuinteAugm
  \break
  | << \tag #'score { f1_\faQuinteAugmBis } \tag #'midi { f'1 } >>
  | bes1_\siSeptMajQuinteAugm
  \break
  | << \tag #'score { e2._\miSeptSusQuatreQuinteDimNeufBemol \melisma e4 \melismaEnd} \tag #'midi { e'2. e4} >>
  | a1
  \break
  | as1_\laBemolNeufOnze
  | g2_\solNeuf   c'_\doSusQuatreNeufReBasse
}

% Silent voice, separate from basseI, carrying the second fret-diagram
% where a bar holds two harmonies -- kept separate so it can't disturb
% basseI's note count, which \lyricsto depends on. Details:
% bateau.claude.md "fretDiagramOverlay".
fretDiagramOverlay = {
  \partial 2
  s2
  s1 s1 s1 s1
  \repeat volta 2 { s1 | s2_\solSeptReBasse s2_\doNeufReBasse }
  s1 s1 s1 s1 s1 s1 s1 s1 s1 s1 s1 s1 s1
  s2_\laSeptSusQuatre s2_\laSept
}

sequenceChordNames = \chordmode {
  | g1:m7
  | c:7.9+
  | f:7+.5+
  | bes:7+
  | e:m7.5-.9
  | a:7.9-
  | aes:7.5-
  | g:7.9

  | g:m7.9
  | c:7.9+.13-
  | f:7+.5+.9
  | bes:7+.5+
  | e:7sus4.5-.9-
  | a2:7sus4     a:7
  | aes1:7.9.11+
  | g2:9         c'2:9sus4
}

% climax

climaxBasse = {
  \voiceTwo
  \bar ".|:"
  \repeat volta 2 {
    | d1_\reMajeur
    | f1_\siBemolFaBasse
  }
  \set Score.currentBarNumber = #29
  \break
  | b1_\siMineur
  | a1_\laMajeur
  \break
  | d1_\reMajeurDeux
  | d1
}

climaxChordNames = \chordmode {
  \repeat volta 2 {
    | d1
    | bes/f
  }
  | b:m
  | a
  | d
  | s
}

climaxTop = {
  \voiceOne
  \repeat volta 2 {
    | d''1
    | d''
  }
  | d''
  | e''
  | fis''
  | fis''
}

climaxInner = {
  \voiceThree
  \repeat volta 2 {
    | <d' fis' a'  >1
    | <d' f'   bes'>
  }
  | <fis' b'   >
  | <a'   cis''>
  | <a'   d''  >
  | <a'   d''  >
}

% outro

outroBasse = {
  \voiceTwo
  | d2 d2
  \noBreak
  | d2 d2
  \noBreak
  | d2 d4. d8~
  \noBreak
  | d1
}

outro = {
  \voiceOne
  | <gis d'>2 <gis d'>
  | <gis d'>  <gis d'>
  | <gis d'>  <gis d'>4. <gis d'>8~
  | <gis d'>1
}

outroLeadGuitar = {
  \voiceOne
  | d'2. g'16 f'16 g'16 a'16
  | f'8. d'16~ d'2 fis'16 f'16 c'8
  | d'2.. d'8~
  | d'1
}

outroEcho = {
  | r4 c'8.\glissando d'16~d'2
  | r4 c'8.\glissando d'16~d'2
  | r4 c'8.\glissando d'16~d'4. d'8~
  | d'1
}

%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%

\markup {
  \vspace #1
}

pieceMusic = \transpose c' c {
  % \new StaffGroup 
  { <<
    \set StaffGroup.systemStartDelimiter = #'SystemStartSquare
    \new Staff = "introMelody" \with {
      \RemoveEmptyStaves
      \consists "Timing_translator"
      instrumentName = "Guitare solo"
    } {
      \set Staff.midiInstrument = "acoustic guitar (nylon)"
      \clef "treble_8"
      \key g \major
      \partial 2
      r8 d'''16 a''16 g''16 f''16 d''8
      \introLeadGuitar
      \bar "|"
      d''2
    }
    \new Staff = "introEcho" \with {
      \consists "Timing_translator"
      instrumentName = "Guitare bottleneck"
    } {
      \set Staff.midiInstrument = "vibraphone"
      \clef "treble_8"
      \key g \major
      \partial 2
      r2
      \introEcho
      \bar "|"
      r2
    }
    \new Staff = "main" \with {
      instrumentName = \markup \concat { "Guitare" \super \with-color #footnoteColor "[1]" " et Basse" }
    } {

    \set Staff.midiInstrument = "acoustic guitar (nylon)"
    \set Voice.midiInstrument = "acoustic guitar (nylon)"

    % { part I
    <<
      \new ChordNames = "introCN" \with {
        alignAboveContext = "main"
      } {
        \partial 2
        s2
        \introChordNames
      }
      \new ChordNames = "mainCN" \with {
        alignBelowContext = "main"
      } {
        \chordNameBelow
        \partial 2
        s2
        s1 s1 s1 s1
        \repeat volta 2 \vampChordNames
        \sequenceChordNames
        \climaxChordNames
        \chordmode { d1:7 s1 s1 s1 }
        \repeat volta 2 \vampChordNames
      }
      {
      \new Voice = "basseI" {
        \set midiInstrument = "acoustic bass"
        \set Voice.instrumentTransposition = c
        \key g \major

        \section
        \footnote \markup \null #'(0 . 0) \markup \with-color #footnoteColor \abs-fontsize #9
          \override #'(word-space . 0.3) \wordwrap {
          "[1]" "6ème" "corde" "accordée" "en" "ré" "(drop" "D)."
        } \sectionLine "Intro"
        \partial 2
        r2
        \noBreak
        \voiceTwo
        \introBasse

        \bar ".|:"
        \section \sectionLine "Vamp"
        \repeat volta 2 \vampBasse
        \set Score.currentBarNumber = #9
        \break

        \key d \minor
        \section \sectionLine "Sequence"
        \sequenceBasse
        \set Score.currentBarNumber = #25
        \once \overrideProperty Score.NonMusicalPaperColumn.line-break-system-details
          #'((extra-offset . (0 . 1)))
        \break

        \key d \major
        \section
        \footnote \markup \null #'(0 . 0) \markup \with-color #footnoteColor \abs-fontsize #9
          \override #'(word-space . 0.3) \wordwrap {
          "[2]" "La" "section" "Climax" "cite" "les" "accords" "de" "conclusion" "de" "Richard" "Strauss,"
          \italic "Vier letzte Lieder,"
          "n°" "4," "«" "Im" "Abendrot" "»" "(tonalité" "originale" ":" "mi" "bémol" "majeur" ";" "transposée" "en" "ré)."
        } \sectionLine \markup \concat { "Climax" \super \with-color #footnoteColor "[2]" }
        \climaxBasse
        \once \overrideProperty Score.NonMusicalPaperColumn.line-break-system-details
          #'((extra-offset . (0 . 1)))
        \break

        \key g \major
        \section \sectionLine "Vamp"
        | d'1 | d'1
        \break
        | d'1 | d'1
        \break
        \repeat volta 2 {| d1 | d1 }
      }
      }
      \new Voice = "accordsI" {
        \set midiInstrument = "acoustic guitar (nylon)"
        \partial 2
        s2
        \voiceOne
        \intro

        \repeat volta 2 \vamp
        % Only Sequence+Climax split into melody/inner voices: elsewhere
        % the chords' top note is just a static D pedal, not a moving
        % line, so there's nothing there worth calling out separately.
        % Details: bateau.claude.md "accordsI top/inner split".
        <<
          {
            \voiceOne
            \override NoteHead.color = #melodyVoiceColor
            \override Stem.color = #melodyVoiceColor
            \override Accidental.color = #melodyVoiceColor
            \override Tie.color = #melodyVoiceColor
            \override Slur.color = #melodyVoiceColor
            \set midiInstrument = "celesta"
            \sequenceTop
            \climaxTop
            \revert NoteHead.color
            \revert Stem.color
            \revert Accidental.color
            \revert Tie.color
            \revert Slur.color
            \set midiInstrument = "acoustic guitar (nylon)"
          }
          \new Voice = "accordsIInner" {
            \set midiInstrument = "acoustic guitar (nylon)"
            \voiceThree
            \sequenceInner
            \climaxInner
          }
        >>
        \vampRiff
        \repeat volta 2 \vamp
      }
      \new Voice = "fretExtraI" { \voiceFour \fretDiagramOverlay }
      \new Lyrics \lyricsto "basseI" {
        \skip 1 \skip 1 \skip 1 \skip 1 \skip 1 \skip 1 \skip 1 \skip 1
        <<
          \textOne
          \new Lyrics = "oneAndAHalf" {
            \set associatedVoice = "basseI"
            \textOneAndAHalf
          }
        >>
        \textTwoThreeFourFive
        <<
          \textSix
          \new Lyrics = "sixAndAHalf" {
            \set associatedVoice = "basseI"
            \textSixAndAHalf
          }
        >>
        \textSeven
        \textHeight
        <<
          \new Lyrics = "nine" {
            \set associatedVoice = "basseI"
            \textNine
          }
          \new Lyrics = "nineAndAHalf" {
            \set associatedVoice = "basseI"
            \textNineAndAHalf
          }
        >>
      }
    >>
    % end of part I

    }
  >> }
}

\score {
  \keepWithTag #'score \pieceMusic

  \layout {
    \clef "treble_8"
    \time 4/4
    indent = #18
    short-indent = #0
    \override LyricText.self-alignment-X = #LEFT
    \accidentalStyle modern-voice-cautionary
    \context {
      \Score
      \override RehearsalMark.self-alignment-X = #LEFT
      \override SectionLabel.padding = #2
    }
    \context {
      \Lyrics
      \override LyricText.font-name = "URW Bookman, URW Bookman L"
      \override LyricText.font-size = #0.5
    }
    \context {
      \ChordNames
      chordNameExceptions = #chExceptions
    }
  }
}

% Kept right after the body's \layout score (and before the Outro's own
% \score below) so this -- the main piece -- claims the unsuffixed
% "bateau.3.midi" name; the Outro's MIDI then becomes "bateau.3-1.midi".
\score {
  \unfoldRepeats \keepWithTag #'midi \pieceMusic

  \midi {
    \tempo 4 = 70
    \context {
      \Staff
      \remove "Staff_performer"
    }
    \context {
      \Voice
      \consists "Staff_performer"
    }
    \context {
      \ChordNames
      \remove "Note_performer"
    }
  }
}

% Inlined below from build/bateau_poem_continuation.ily so this file is self-contained.

\markup \column {
  \sectionLineMarkup "Sequence"
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑩" "J’ai rêvé la nuit verte aux neiges éblouies," } }
      \line { \with-color #evenVoiceColor "Baisers montant aux yeux des mers avec lenteurs," }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "La circulation des sèves inouïes," }
      \line { \with-color #evenVoiceColor "Et l’éveil jaune et bleu des phosphores chanteurs !" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑪" "J’ai suivi, des mois pleins, pareille aux vacheries" } }
      \line { \with-color #evenVoiceColor "Hystériques, la houle à l’assaut des récifs," }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Sans songer que les pieds lumineux des Maries" }
      \line { \with-color #evenVoiceColor "Pussent forcer le mufle aux Océans poussifs !" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑫" "J’ai heurté, savez-vous, d’incroyables Florides" } }
      \line { \with-color #evenVoiceColor "Mêlant aux fleurs des yeux de panthères à peaux" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "D’hommes ! Des arcs-en-ciel tendus comme des brides" }
      \line { \with-color #evenVoiceColor "Sous l’horizon des mers, à de glauques troupeaux !" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑬" "J’ai vu fermenter les marais énormes, nasses" } }
      \line { \with-color #evenVoiceColor "Où pourrit dans les joncs tout un Léviathan !" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Des écroulements d’eaux au milieu des bonaces," }
      \line { \with-color #evenVoiceColor "Et les lointains vers les gouffres cataractant !" }
    }
  }
}

\markup \column {
  \sectionLineMarkup "Climax"
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑭" "Glaciers, soleils d’argent, flots nacreux, cieux de braises !" } }
      \line { \with-color #evenVoiceColor "Échouages hideux au fond des golfes bruns" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Où les serpents géants dévorés des punaises" }
      \line { \with-color #evenVoiceColor "Choient, des arbres tordus, avec de noirs parfums !" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑮" "J’aurais voulu montrer aux enfants ces dorades" } }
      \line { \with-color #evenVoiceColor "Du flot bleu, ces poissons d’or, ces poissons chantants." }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "— Des écumes de fleurs ont bercé mes dérades" }
      \line { \with-color #evenVoiceColor "Et d’ineffables vents m’ont ailé par instants." }
    }
  }
}

\markup \column {
  \sectionLineMarkup "Vamp"
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑯" "Parfois, martyr lassé des pôles et des zones," } }
      \line { \with-color #evenVoiceColor "La mer dont le sanglot faisait mon roulis doux" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Montait vers moi ses fleurs d’ombre aux ventouses jaunes" }
      \line { \with-color #evenVoiceColor "Et je restais, ainsi qu’une femme à genoux…" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑰" "Presque île, ballottant sur mes bords les querelles" } }
      \line { \with-color #evenVoiceColor "Et les fientes d’oiseaux clabaudeurs aux yeux blonds." }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Et je voguais, lorsqu’à travers mes liens frêles" }
      \line { \with-color #evenVoiceColor "Des noyés descendaient dormir, à reculons !" }
    }
  }
}

\markup \column {
  \sectionLineMarkup "Sequence"
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑱" "Or moi, bateau perdu sous les cheveux des anses," } }
      \line { \with-color #evenVoiceColor "Jeté par l’ouragan dans l’éther sans oiseau," }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Moi dont les Monitors et les voiliers des Hanses" }
      \line { \with-color #evenVoiceColor "N’auraient pas repêché la carcasse ivre d’eau ;" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑲" "Libre, fumant, monté de brumes violettes," } }
      \line { \with-color #evenVoiceColor "Moi qui trouais le ciel rougeoyant comme un mur" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Qui porte, confiture exquise aux bons poètes," }
      \line { \with-color #evenVoiceColor "Des lichens de soleil et des morves d’azur ;" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "⑳" "Qui courais, taché de lunules électriques," } }
      \line { \with-color #evenVoiceColor "Planche folle, escorté des hippocampes noirs," }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Quand les Juillets faisaient crouler à coups de triques" }
      \line { \with-color #evenVoiceColor "Les cieux ultramarins aux ardents entonnoirs ;" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "㉑" "Moi qui tremblais, sentant geindre à cinquante lieues" } }
      \line { \with-color #evenVoiceColor "Le rut des Béhémots et les Maelstroms épais," }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Fileur éternel des immobilités bleues," }
      \line { \with-color #evenVoiceColor "Je regrette l’Europe aux anciens parapets !" }
    }
  }
}

\markup \column {
  \sectionLineMarkup "Climax"
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "㉒" "J’ai vu des archipels sidéraux ! Et des îles" } }
      \line { \with-color #evenVoiceColor "Dont les cieux délirants sont ouverts au vogueur :" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "— Est-ce en ces nuits sans fonds que tu dors et t’exiles," }
      \line { \with-color #evenVoiceColor "Million d’oiseaux d’or, ô future Vigueur ?" }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "㉓" "Mais, vrai, j’ai trop pleuré ! Les Aubes sont navrantes." } }
      \line { \with-color #evenVoiceColor "Toute lune est atroce et tout soleil amer :" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "L’âcre amour m’a gonflé de torpeurs enivrantes." }
      \line { \with-color #evenVoiceColor "Ô que ma quille éclate ! Ô que j’aille à la mer !" }
    }
  }
}

\markup \column {
  \sectionLineMarkup "Vamp"
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "㉔" "Si je désire une eau d’Europe, c’est la flache" } }
      \line { \with-color #evenVoiceColor "Noire et froide où vers le crépuscule embaumé" }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Un enfant accroupi, plein de tristesse, lâche" }
      \line { \with-color #evenVoiceColor "Un bateau frêle comme un papillon de mai." }
    }
  }
}

\markup \column {
  \vspace #0.5
  \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
  \column {
    \fill-line {
      \line { \with-color #oddVoiceColor \concat { \verseNumber "㉕" "Je ne puis plus, baigné de vos langueurs, ô lames," } }
      \line { \with-color #evenVoiceColor "Enlever leur sillage aux porteurs de cotons," }
    }
    \fill-line {
      \line { \with-color #oddVoiceColor "Ni traverser l’orgueil des drapeaux et des flammes," }
      \null
    }
  }
}

\markup {
  \vspace #2
}

% Independent piece, own timing from bar 1. \new StaffGroup is
% deliberately commented out (kept for possible reuse) -- same in
% pieceMusic. Details: bateau.claude.md "StaffGroup".
outroMusic = {
  % \new StaffGroup
  { <<
    \set StaffGroup.systemStartDelimiter = #'SystemStartSquare
    \new Staff = "outroMelody" \with {
      \RemoveEmptyStaves
      instrumentName = "Guitare solo"
    } {
      \set Staff.midiInstrument = "acoustic guitar (nylon)"
      \set Score.currentBarNumber =#104
      \clef "treble_8"
      \key g \major
      r2 r16 a16 d'16 a'16 g'16 f'16 d'16 c'16
      \bar "||"
      \outroLeadGuitar
      \bar "|."
    }
    \new Staff = "outroEcho" \with {
      \RemoveEmptyStaves
      instrumentName = "Guitare bottleneck"
    } {
      \set Staff.midiInstrument = "vibraphone"
      \clef "treble_8"
      \key g \major
      r1
      \bar "||"
      \outroEcho
      \bar "|."
    }
    \new Staff = "outroMain" \with {
      instrumentName = "Guitare et Basse"
    } {
      \set Staff.midiInstrument = "acoustic guitar (nylon)"
      <<
        \new ChordNames \with {
          alignAboveContext = "outroMain"
        } {
          \chordmode {
            s1
            d1:sus4+ s1 s1 s1
          }
        }
        \new Voice = "outroBasseVoice" {
          \set midiInstrument = "acoustic bass"
          \key g \major
          \voiceTwo
          % Same as vampBasse's 2nd bar (no fret diagram there either).
          % The poem's very last verse (moved here from the end of the
          % poem continuation, see generate_lyrics.py's last_strophe
          % special-case) sits below this note, left-aligned to the
          % same common margin as the odd verses -- same mechanism as
          % \offsetLeft, just for a TextScript instead of a LyricText.
          \once \override Voice.TextScript.after-line-breaking =
            #(lambda (grob)
               (let* ((sys  (ly:grob-system grob))
                      (left (car (ly:grob-extent grob sys X))))
                 (ly:grob-translate-axis! grob (- 0 left) X)))
          d,1_\markup {
            \override #'(font-name . "URW Bookman, URW Bookman L") \fontsize #0.5
            \with-color #evenVoiceColor
            "Ni nager sous les yeux horribles des pontons"
          }
          \noBreak
          \section \sectionLine "Outro"
          \outroBasse
        }
        \new Voice = "outroAccordsVoice" {
          \voiceOne
          % Same as vamp's 2nd bar, one octave lower to match \outro's
          % own register (gis/d') instead of vamp's (higher up).
          <f   b  d'~>2 <e  bes  d'>2
          \outro
        }
      >>
    }
  >>
  }
}

\score {
  \outroMusic

  \layout {
    \clef "treble_8"
    \time 4/4
    indent = #18
    short-indent = #0
    \context {
      \Score
      barNumberVisibility = #all-bar-numbers-visible
      \override BarNumber.break-visibility = #begin-of-line-visible
      \override SectionLabel.padding = #2
    }
  }

  \midi {
    \tempo 4 = 70
    \context {
      \Staff
      \remove "Staff_performer"
    }
    \context {
      \Voice
      \consists "Staff_performer"
    }
    \context {
      \ChordNames
      \remove "Note_performer"
    }
  }
}

