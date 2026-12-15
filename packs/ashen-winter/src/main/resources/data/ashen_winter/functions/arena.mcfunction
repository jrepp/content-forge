# Stand at the southern end of a clear build site with room to the north.
place template ashen_winter:winter_arena ~-24 ~-1 ~-30
execute align xyz positioned ~0.5 ~ ~-11.5 if block ~ ~-1 ~ minecraft:polished_deepslate unless entity @e[type=ashen_winter:raven,distance=..32] run function ashen_winter:roost
