"""Keyed 20 Hz combat clips. Authored in Blockbench coordinates, facing +Z."""
from math import atan2, acos, degrees, hypot, sin, cos, pi, radians
from collections import defaultdict


def stance(r, drop, shift, feet):
    """Two-link sagittal IK, retaining the original stagger and lateral offsets."""
    pose = {("hips", "position"): (shift, -drop, 0)}
    for side, (target, lift) in zip(("far", "near"), feet):
        leg, shin, foot = (side + part for part in ("_leg", "_greave", "_foot"))
        hip, knee, ankle = [r.groups[b][0]["origin"] for b in (leg, shin, foot)]
        upper = hip[1]-knee[1]
        a, b = hypot(upper,knee[2]), knee[1]-ankle[1]
        d = hip[1]-drop-ankle[1]-lift
        reach = hypot(d,target)
        assert abs(a-b) <= reach <= a+b+.001
        # Angles measured from vertical down toward the front.
        thigh = atan2(target,d)+acos(min(1,(a*a+reach*reach-b*b)/(2*a*reach)))
        calf = atan2(target-a*sin(thigh),d-a*cos(thigh))
        pitch = degrees(atan2(knee[2],upper)-thigh)
        bend = degrees(thigh-calf)
        pose[leg] = (pitch,0,0)
        pose[shin] = (bend,0,0)
        pose[foot] = (-pitch-bend,0,0)
        # Absorb lateral travel along the leg instead of sliding a planted boot.
        pose[(shin,"position")] = (-shift*.5,0,0)
        pose[(foot,"position")] = (-shift*.5,0,0)
    return pose


def clip(r, name, frames, loop=False):
    channels = defaultdict(list)
    for tick, pose in frames:
        for key, values in pose.items():
            key = key if isinstance(key,tuple) else (key,"rotation")
            channels[key].append((tick,[round(v,4) for v in values]))
    if loop:
        assert all(keys[0][1]==keys[-1][1] for keys in channels.values())
    r.clip(name,frames[-1][0],channels,loop)


def walk(r):
    frames=[]
    # Stance travels 13 units in 16 ticks. Contact, compression, push, swing, plant.
    def boot(t):
        if t <= 16:
            return (6.5-13*t/16,0)
        return {18:(-7,1.5),20:(-5.6,3.4),22:(-2,4.5),24:(1.2,4.8),
                26:(4.6,3.8),28:(6.7,2.6),30:(7,1.5)}[t]
    for t in range(0,33,2):
        p=t*pi/16
        drop=[2,3.4,3.15,2.45,1.7,1.4,1.55,1.75][t//2%8]
        pose=stance(r,drop,-1.85*sin(p),[boot(t%32),boot((t+16)%32)])
        swing=cos(p)
        pose.update(cuirass=(4+drop,9*swing,-4*sin(p)),helm=(-3-drop*.6,-7*swing,3*sin(p)),
                    sword_arm=(9*swing-9,0,-5),sword_bracer=(-7-3*sin(p),0,0),
                    sword_hand=(16-9*swing+3*sin(p),0,0),starbrand=(0,0,15+4*sin(p-.5)),
                    free_arm=(-23*swing,0,5),free_bracer=(-12+7*sin(p),0,0),
                    mantle=(5+4*sin(2*p-1),-5*cos(p-.7),2*sin(p)),
                    train_left=(5*sin(p-.8),0,-4),train_right=(-5*sin(p-.8),0,4))
        frames.append((t,pose))
    clip(r,"walk",frames,True)


def animate(r):
    walk(r)
    # Empty attachment carried by the off-hand, just beyond the gauntlet.
    r.group("shadow_origin", (21.8125,33.125,6.5), "free_hand")
    def action(name, rows, loop=False):
        frames=[]
        for t,drop,shift,lean,twist,roll,arm,elbow,sweep,elevation,reach,spread,trail in rows:
            pose=stance(r,drop,shift,[(0-3.5,0),(6.8125,0)])
            pose.update(cuirass=(lean,twist,roll),helm=(-lean*.65,-twist*.78,-roll*.8),
                        sword_arm=(arm,0,-5*drop),sword_bracer=(elbow,0,0),
                        sword_hand=(-arm-elbow,0,0),swivel=(0,sweep,0),
                        starbrand=(0,0,elevation+5*drop),
                        free_arm=(-reach*.75,-reach*.29,spread*12),
                        free_bracer=(-reach*.28,0,0),free_hand=(reach*1.03,reach*.25,0),
                        mantle=(trail,-twist*.45,-roll*.7),
                        train_left=(trail*.4,-twist*.22,-trail*.5),
                        train_right=(trail*.4,-twist*.22,trail*.5))
            for i in range(4):
                pose[f"claw_{i}"]=(-18*spread,0,(i-1.5)*19*spread)
            frames.append((t,pose))
        clip(r,name,frames,loop)
    # tick, sink, sway, torso xyz, shoulder, elbow, swivel, blade, off-hand, spread, cape
    rest=(0,)*12
    action("slash",[
        (0,*rest),
        (4,1,-.6,4,-12,4,-8,-12,-20,19,4,.2,2),
        (9,2.6,-1.7,-5,-31,9,-35,-28,-94,67,17,.4,7),
        (12,2.9,-1.9,-8,-36,10,-46,-29,-106,82,22,.5,10),
        (14,2.5,-1,-4,-19,7,-43,-24,-87,67,14,.4,13),
        (16,2,.45,6,4,1,-31,-14,-63,42,-18,.2,18),
        (18,3,1.7,12,26,-8,-18,-9,-26,19,-33,.1,20),
        (20,3.6,2,14,34,-11,-15,-6,-15,17,-35,0,17),
        (23,3.5,1.8,11,29,-9,-18,-8,-14,17,-31,0,9),
        (28,2,.6,6,12,-3,-13,-7,-7,14,-12,0,-1),
        (33,.6,0,1,2,0,-3,-2,-1,4,0,0,-2),
        (36,*rest)])
    action("guard",[
        (t,3.7+.25*w,.7,10+w,12,-4,-24-w,-24,0,58+w,43+w,.55,4-w)
        for t,w in [(0,0),(8,1),(16,0),(24,-1),(32,0)]],True)
    action("cast",[
        (0,*rest),
        (5,1,.7,4,10,-4,-5,-6,0,10,32,.2,3),
        (11,2,1,-5,17,-7,-10,-4,0,15,72,.5,8),
        (16,2.4,.4,-7,11,-5,-12,-5,0,17,92,.83,10),
        (21,2.6,0,-6,6,-3,-12,-4,0,20,94,1,13),
        (23,2.9,-.3,2,-9,0,-15,-5,0,22,102,1,15),
        (24,3.2,-.7,9,-20,3,-19,-6,0,24,108,1,19),
        (26,2.6,-.9,4,-16,1,-14,-4,0,20,97,.85,22),
        (30,2,-.6,1,-11,0,-9,-4,0,15,89,.75,13),
        (37,1,0,4,-5,0,-4,-3,0,10,38,.25,3),
        (44,*rest)])
