"""Furnishings for the Seven Kettles longhouse. Reuse the hearth material atlas."""
def carve(start,b,band,bottle):
    # Stepped octagons, split into strips so the liquid sits below the lip.
    def roundel(c,y,h,r,cut):
        b(c,8-r+cut,y,8-r,2*(r-cut),h,cut)
        b(c,8-r,y,8-r+cut,2*r,h,2*(r-cut))
        b(c,8-r+cut,y,8+r-cut,2*(r-cut),h,cut)
    for name,body,trim,brew,ingredient in [
            ('bog_cauldron',0,10,11,'slime_ball'),('ember_cauldron',8,9,14,'magma_cream')]:
        start(name,'cauldron '+ingredient+' charcoal',11,1)
        for x in (3,10):
            for z in (3,10):b(0,x,0,z,3,3,3)
        roundel(9,1,2,3,1)
        for c,y,h,r,t in [(body,3,2,5,2),(body,5,2,6,2),(trim,7,1,7,2),(body,8,4,7,2),(0,12,1,6,2),(brew,13,1,6,2)]:
            roundel(c,y,h,r,t)
        for z in (1,14):b(trim,4,13,z,8,2,1)
        for x in (1,14):
            b(trim,x,13,4,1,2,8)
            for z in (2,12):b(trim,2 if x==1 else 12,13,z,2,2,2)
            b(9,0 if x==1 else 15,10,5,1,2,6)
        for x in (4,7,10):b(6,x,8.5,.5,1.5,2,.5)
        for x,z in [(5,7),(8,10),(10,5)]:b(7,x,14,z,1,.5,1)
    # A nine-block ceremonial kettle. Corner faces north and west before rotation.
    start('kettle_corner','iron_ingot blackstone copper_ingot',0,4)
    for j in range(8):
        z=14-j*2
        b(0,j*2,4,z,2,7,16-z)
        b(8,j*2,11,z,2,2,16-z)
        b(15,j*2,13,z,2,1,16-z)
        b(9,j*2,14,z,2,2,2)
    b(0,9,0,9,6,4,6);b(8,8,1,8,8,1,8)
    start('kettle_rim','iron_ingot blackstone bone',0,4)
    b(0,0,2,5,16,3,11);b(0,0,5,1,16,6,15)
    b(8,0,11,0,16,2,16);b(15,0,13,0,16,1,16);b(9,0,14,0,16,2,2)
    for x in (2,6,10):b(6,x,7,0,3,4,1);b(7,x+.5,5,0,2,2,1)
    start('midnight_brew','cauldron amethyst_shard soul_sand',14,1)
    band(0,0,8,12);band(15,12,8,2)
    for x,z in [(2,7),(5,12),(8,5),(10,10),(13,3)]:b(11,x,14,z,2,.5,2)
    def cord(x,y,z,h):
        for k in range(h):b(3 if k%2 else 4,x,y+k,z,1,1,1)
    start('hanging_vials','chain glass_bottle glass_bottle glow_berries',6,1)
    b(2,1,14,6,14,2,4)
    for i,(h,c) in enumerate([(3,11),(7,15),(5,14)]):
        x=2+i*4
        cord(x+1,14-h,7,h);bottle(x,8-h,6,c)
        b(9,x,12-h,5.75,3,.5,.25)
    start('bone_chimes','bone bone string copper_ingot',0,1)
    cord(7,13,7,3);b(2,1,12,6,14,1,3)
    for i,h in enumerate([4,7,9,6,4]):
        x=1+i*3
        cord(x+.5,10,7,2)
        b(6,x+.5,10-h,7,1,h,1)
        for y in (9,10-h):b(7,x,y,6.5,2,1,2)
    start('rib_fence','bone_block bone spruce_fence',0,3)
    for y in (3,9):b(1,0,y,8,16,2,2)
    for i in range(4):
        x=1+i*4
        b(6,x,0,6,2,11,2);b(7,x,11,5,2,2,2);b(6,x,13,4,2,1,2)
        b(4,x-.25,8,5.5,2.5,1,2.75)
    def skull(x,y,z):
        b(6,x,y+2,z,6,5,5);b(7,x+1,y+7,z+1,4,1,3)
        for k in (0,3):b(0,x+.5+k,y+3,z-.5,2,2,.5)
        for k in (1,2.5,4):b(7,x+k,y,z,1,2,2)
        b(1,x+2.5,y+2,z-.5,1,1,.5)
    start('skull_altar','bone_block blackstone redstone',4,1)
    band(0,0,7,2);band(12,2,6,3);band(8,5,7,1)
    skull(5,6,5)
    for x in (2,12):b(6,x,6,6,2,4,2);b(9,x+.5,10,6.5,1,2,1)
    for n,skin,hair,bead,mat in [('shrunken_head',2,0,11,'brown_wool'),('thorn_head',5,1,14,'moss_block')]:
        start(n,'carved_pumpkin string '+mat,0,1)
        cord(7,12,7,4)
        b(hair,3,9,4,10,3,8);b(hair,5,12,6,6,1,4)
        b(skin,4,4,4,8,5,7);b(skin,5,2,4,6,2,6)
        for x in (4,9):
            b(0,x,6,3.5,3,2,.5);b(bead,x+1,6.5,3,1,1,.5)
            b(6,x,8,3.5,3,.5,.5)
        b(3,7,5,3,2,2,1);b(0,5,3,3.5,6,1,.5)
        for x in (5.5,7.5,9.5):b(6,x,2.5,3,.5,2,.5)
        for x in (2,12):
            b(hair,x,2,6,2,8,4);b(9,x,1,6,2,1,4);b(bead,x+.5,0,7,1,1,2)
    start('drying_herbs','string fern sweet_berries',0,2)
    b(3,1,14,7,14,2,2)
    for i,x in enumerate((2,7,12)):
        cord(x,9,7,5)
        for j in range(3):b(5,x-1+j,2+i+j,6,1,8-i-j,3)
        b(4,x-1,9,5.5,3,1,3.5);b(14,x,3+i,5,2,2,1)
    start('spirit_lantern','soul_lantern bone chain',12,1)
    cord(7,11,7,5)
    for c,y,r,h in [(8,1,3,1),(0,2,4,1),(11,3,3,6),(0,9,4,1),(9,10,3,1)]:band(c,y,r,h)
    for x in (4,11):
        for z in (4,11):b(6,x,3,z,1,6,1)
    def doll():
        b(3,6,4,6,4,6,4);b(4,2,7,7,12,2,2)
        for x in (5,9):b(4,x,1,7,2,3,2)
        b(6,5,10,5,6,5,6);b(1,5,13,4,6,1,1)
        for x in (6,9):b(0,x,11,4,1.5,1.5,1)
        b(14,6,6,5,4,1,1);b(14,7,5,5,2,1,1)
    start('poppet_shrine','@stitched_poppet dark_oak_planks',0,1)
    band(1,0,7,1);b(12,2,1,11,12,14,2);doll()
    start('stitched_poppet','wheat string red_wool',0,1,'item');doll()
    start('bone_rattle','bone dried_kelp gold_nugget',0,1,'item')
    band(6,0,1,8);band(9,6,2,2);skull(5,8,5)
    start('ward_bundle','leather feather lapis_lazuli',0,1,'item')
    for c,y,h,r in [(2,2,2,3),(1,4,5,5),(9,9,1,3),(3,10,3,2)]:band(c,y,r,h)
    b(11,6,5,2,4,3,1);b(6,10,9,6,2,6,1)
    for name,c,mat in [('ghost_vial',11,'glow_berries'),('briar_vial',14,'sweet_berries'),('dream_vial',15,'amethyst_shard')]:
        start(name,'glass_bottle '+mat+' sugar',0,1,'item')
        for col,y,h,r in [(10,1,1,3),(c,2,6,4),(13,8,1,3),(10,9,3,1.5),(9,12,1,2),(3,13,2,1)]:
            band(col,y,r,h)
        b(7,5,4,3.5,1,3,.5);b(6,7,3,3.5,4,2,.5)
    start('tooth_necklace','bone leather string',0,1,'item')
    for i in range(6):
        for x in (2+i,13-i):
            b(9,x,13-i,7,1,2,1)
            if i%2:b(6,x,10-i-i//2,7,1,3+i//2,1)
