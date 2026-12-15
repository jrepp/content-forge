# Seven Kettles behavior and collision validation

The encounter owns a server-authoritative state machine. Animation consumes its
transitions. A rendered pose, an animation clip name, and a successful resource
load do not establish an active encounter.

```mermaid
stateDiagram-v2
    [*] --> Active: start practice or combat
    [*] --> Frozen: start pose
    state Active {
        [*] --> Ready
        Ready --> Windup: tell_started
        Windup --> Warning: warning at tick 4
        Warning --> CounterWindow: reveal at tick 20
        CounterWindow --> Recovery: release at tick 60
        Recovery --> Ready: recovered at tick 80
        CounterWindow --> WardOpen: successful counter before tick 60
        WardOpen --> Ready: ward expires after 160 ticks
        WardOpen --> PhaseTransition: boss health floor reached
        PhaseTransition --> Windup: next phase after ascent
    }
    Active --> Terminal: death or removal
    Frozen --> Terminal: removal
```

Lifecycle, combat substate, ward and phase form one composite state snapshot.
The lifecycle gates child behavior. Reedwife is unwarded; the other six require
their crafted counter in the revealed window. Mother Midnight alone has three
phases, encoded as 0/1/2 in events and presented as I/II/III in the game.
`EncounterFlow.java` supplies the actual guards and deadlines; deterministic
Java tests must accompany changes to those rules.

## Event contract and independent validation

Each `SK_EVENT` log record carries schema version, encounter UUID, variant,
strictly increasing event sequence, world tick, entity ID, mode, full state,
previous state on changes, event name, clip, cast sequence, cast start, tell
start, ward deadline, health and position. Movement samples record target
entity and requested/resolved displacement around the actual movement call.
A canonical state transition precedes its
observational effects. Ordinary potion throws use `throw_release`; `release`
is reserved for the signature state transition. Event timestamps use world
ticks, not wall-clock timing.

Run the independent validator on a fresh server log or an extracted JSONL trace:

```sh
uv run --locked python packs/seven-kettles/tools/test_validate_behavior.py
uv run --locked python packs/seven-kettles/tools/validate-behavior.py TRACE.log \
  --require-all-variants --require-counters --require-boss-phases \
  --require-terminal --require-school-effects --require-motion \
  --require-applied-effects --require-ward-expiry --output REPORT.json
```

The flags require complete attack cycles for all seven variants, successful
counter paths for all six warded variants, the final boss phase, and terminal
coverage for every variant, plus school-specific effect outcomes and nonzero
resolved movement for every variant. `--require-applied-effects` additionally
requires real effects for every school and every boss phase. The report
keeps preview, immune, missed, resisted and applied outcomes separate. Without these flags, a valid partial trace is
reported as partial coverage rather than a full acceptance run. Missing event
sequences, unknown state transitions, inconsistent parent/child states, wrong
ward state, early releases, late counters, phase jumps and effects after
termination fail validation. Negative controls verify these rejections.

These server events establish authoritative behavior order. They do not prove
client animation synchronization, successful damage, movement collision or
material rendering. Bind acceptance to the packaged mod hash and retain
separate scene probes, school-specific effect outcomes and client evidence.

## Collision scene acceptance

For each actual spawned variant, record the registered dimensions and current
bounding box; probe body selection rays, floor support and movement clipping
against a known solid obstacle. Retain requested and resolved displacements,
contact identities and overlap/penetration results. A visual silhouette may
extend beyond a living entity's collision box. A visual investigation should
show both in a debug capture; the current acceptance records numeric body/ray
and movement probes.

Minecraft living entities normally provide a soft push interaction rather than
forming solid walls. Validate entity push separately from block collision and
selection rays. Do not infer a physics failure solely from being able to pass
through a witch. Conversely, successful block-data queries do not establish
that movement is clipped correctly.

A clean run begins with the intended client attached to the intended dojo
server, an active practice/combat actor, and no frozen pose actor left as the
interactive test subject. Restore temporary probe scene blocks and participant
state, then leave the requested dojo in an active, clearly identified mode.

## Evidence status

`work/seven-kettles-clean-validation/shutdown.json` records the clean shutdown
of all 16 discovered Java processes, including graceful saves/stops for all five
authorities. The final [acceptance receipt](../work/seven-kettles-state-final-evidence/acceptance.json)
binds the deployed JAR, source hashes, test results and evidence. On the fixed
build, **21 Java state-machine cases and 26 independent Python checks passed**.
The strict [trace report](../work/seven-kettles-state-final-evidence/independent-behavior.json)
validated 974 events across 40 encounters with every required flag enabled:
all seven attack cycles, resolved movement, school effects, six counters,
three boss counter paths, terminal guards and applied effects in all boss phases.

The [scene results](../work/seven-kettles-state-final-evidence/collision.json)
retain seven actual body bounds, body rays, floor/wall/free-space clipping and
normal living-entity soft-push semantics. They include 315 status identity
samples. The scene test caught a real defect: Glass Widow's illusion echoes
could be selected by the status command and had no encounter flow. Status and
collision now select the encounter actor, while reset still removes projections.
The pre-fix error is retained in
`work/seven-kettles-clean-validation/glass-status-before-fix.json`.

The [ward guard results](../work/seven-kettles-state-final-evidence/ward-validation.json)
record all six wards expiring after exactly 160 ticks, early and late client
counter packets rejected, and attributed damage blocked again after expiry.
The fixture waits for each station teleport to reach the client and moves the
boss participant inside counter reach before testing.

The [Survival effect results](../work/seven-kettles-state-effects-final/effects.json)
record poison, fire, roots, lunar illusion, blood siphon, footfall damage and all
three boss attacks. Separate player NBT reads retain health, active effects,
fire and velocity. Briar regenerated 4 HP and Bellweather siphoned/healed 6 HP
using explicitly recorded 10% injury fixtures. This distinguishes applied
behavior from the earlier practice previews and safe-lane misses.

The final environment is `work/seven-kettles-state-final`, server loopback
25672/RCON 25682. KettleTester is left Creative at a running Reedwife practice
station; the [loaded view](../work/seven-kettles-state-final/client/dojocapture/screenshots/active-state-loaded.png)
was inspected after chunks arrived. This run qualifies the Fabric 1.20.4
reference lane. It does not establish fresh native Minosoft parity, material
acceptance, multiplayer scaling, gear renderer coverage or release approval.

To reproduce in a fresh prepared dojo with its reference client joined:

```sh
uv run --locked python packs/seven-kettles/tools/probe-behavior.py DOJO NEW_SCENES_DIRECTORY
uv run --locked python packs/seven-kettles/tools/probe-combat.py DOJO
uv run --locked python packs/seven-kettles/tools/probe-effects.py DOJO NEW_EFFECTS_DIRECTORY
uv run --locked python packs/seven-kettles/tools/probe-wards.py DOJO NEW_WARDS_DIRECTORY
```

The combat driver consumes that isolated account's first-clear entitlements.
The effect driver expects progression to have been cleared by the combat test;
it changes the test player's health/status/position and returns it to Creative.
Keep the test world and logs separate from player worlds. Extract a retained
JSONL snapshot from `SK_EVENT` lines before starting another interactive
encounter, then run the strict validator against that immutable snapshot.

### Continuous client capture

With the isolated reference client joined, run the following from the repository root. This resets the selected practice stations, so use a dedicated dojo. Omit the tier list for all seven.

```sh
uv run --locked python packs/seven-kettles/tools/probe-continuity.py DOJO NEW_OUTPUT --tiers 4 7
```

The probe requests 111 consecutive screenshots per station. It matches the encounter ID in the server log and checks warning, reveal, release and recovery at ticks 4, 20, 60 and 80 relative to the tell. Each JSON record includes the server JAR hash, camera coordinates, renderer, events and PNG hashes. Screenshot paths are relative to DOJO. A gap or repeated tick causes a nonzero exit. Repeat that station into a new directory and retain the failed capture separately.

Glass Widow and Mother Midnight blend over three ticks when entering locomotion, brewing and ritual clips. The running controller still follows server time. Frozen poses and impact reactions bypass blending. Compare the lead-in and recovery in context. Each client tick samples one framebuffer, so these recordings cannot establish display refresh smoothness or network parity.
