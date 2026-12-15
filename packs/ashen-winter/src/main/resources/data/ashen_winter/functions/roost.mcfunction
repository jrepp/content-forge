# Coordinates are relative to the challenge spawn. One roll per new flock.
summon ashen_winter:raven ~-6 ~1 ~-1 {PersistenceRequired:1b,Rotation:[-28f,0f]}
summon ashen_winter:raven ~6 ~1 ~-1 {PersistenceRequired:1b,Rotation:[32f,0f]}
summon ashen_winter:raven ~-3 ~3 ~-7 {PersistenceRequired:1b,Rotation:[-45f,0f]}
summon ashen_winter:raven ~3 ~5 ~-4 {PersistenceRequired:1b,Rotation:[80f,0f]}
execute if predicate ashen_winter:rare_scorpion unless entity @e[type=ashen_winter:frost_scorpion,distance=..32] run summon ashen_winter:frost_scorpion ~8 ~ ~8 {PersistenceRequired:1b,Rotation:[65f,0f]}
