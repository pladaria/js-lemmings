# Classic skill assignment

This audit covers assignment eligibility and the builder's completion sequence in the supplied DOS
VGA executables. It does not establish equivalence of every movement, collision or input-selection
routine. Addresses below are offsets in the recovered images, as listed in their assembly files.

| Check              | Lemmings | Xmas 1991 | Oh No! |
| ------------------ | -------- | --------- | ------ |
| Builder assignment | 32bd     | 26c4      | 2f8e   |
| Climber assignment | 329b     | 26a2      | 2f6c   |
| Bomber assignment  | 31c4     | 25cb      | 2e95   |
| Digger assignment  | 320d     | 2614      | 2ede   |
| Miner assignment   | 3598     | 299f      | 3269   |

## Shared rules

The working-skill masks are identical across these editions: blocker f56f, builder f5ef, basher
f76f, miner fd6f and digger f57f. The native engine expresses their eligibility through named
states. Shrugging uses a separate animation flag with a zero action word, so all five working skills
are available from its first frame, as they are for a walker. Another builder cannot be assigned
while the previous staircase is still being built.

In an uninterrupted staircase, warnings occur at updates 154, 170 and 186 after assignment. At
update 192 the twelfth cycle completes, the lemming moves onto its last step and begins shrugging. A
new builder can be assigned immediately, interrupting any of the eight shrug frames, retaining
position and direction and starting with 12 bricks at animation phase zero. Without reassignment,
the lemming becomes a walker at update 200. Lemmings routines 2693, 271e, 27a5 and 2db5 establish
this sequence; the corresponding branches in both expansions agree.

Builder assignment checks the current sprite's top against DOS y=10, before switching sprites. The
native world removes the DOS 16-pixel top margin, so its limit is y=-6. A walker, basher or shrugger
can therefore start at foot y=5; a digger at y=7 and a miner at y=8. Using the builder's new sprite
for every check incorrectly rejects assignments near the ceiling.

Diggers and miners reject steel at their feet silently, without using stock or changing terrain.
Bashers and miners also check the interaction cell ahead: an opposing one-way arrow rejects
silently, while steel plays effect 18. Successful assignments consume one skill and play effect 4.

The bomber mask c003 rejects splatting, exploding, burning and explosion preparation (`ohno`). It
permits an exiting lemming, which normally finishes exiting before the countdown expires. An
existing countdown cannot be replaced. The permanent-ability mask 0103 rejects blockers, splatting
and exploding lemmings; duplicate abilities are not charged.

## Edition-specific climber behavior

Lemmings at 32b3 writes the entire ability/gesture byte to 1 when assigning a climber. During a
shrug this cancels the gesture's motion handler: walking resumes, but its sprite and current
animation phase remain until another action resets them. The port retains this quirk using
`mechanics.climberCancelsShrug` and a separate `animationState`.

Xmas at 26ba and Oh No! at 2f84 instead set only the climber bit. These editions continue the shrug
without moving. Their configurations explicitly disable cancellation. Assigning a floater preserves
the shrug in all three editions because its ability is stored separately.

`test/skill-assignment.test.mjs` exercises all eight skills against 18 action states in each
edition, plus the warning/restart boundary, eight interruption frames, chained stairs, ceiling
thresholds, steel/one-way directions, stock and sounds, bomber preparation, and the climber
animation difference.
