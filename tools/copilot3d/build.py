"""Glidepath copilot characters: MakeHuman (CC0) bodies dressed as airline first officers, seated, rendered.

Run: python3 build.py <id>   (ids in CHARS). Writes out/<id>.blend and out/<id>.png.
"""
import bpy, addon_utils, bmesh, sys, math, os
from mathutils import Vector, Matrix

addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService

OUT = "/tmp/cp/out"; os.makedirs(OUT, exist_ok=True)

def srgb(h):
    h = h.lstrip("#"); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1.0,)

CHARS = {
    "omar":  dict(name="Omar",  gender=1.0, age=0.45, race=(0.10, 0.75, 0.15), skin="#b07a55", hair="#1b1410", eyes="#3b2414", style="short", weight=0.5, muscle=0.6, height=0.6),
    "sofia": dict(name="Sofia", gender=0.0, age=0.42, race=(0.0, 1.0, 0.0),   skin="#e2b597", hair="#4a2c1a", eyes="#4a6b3a", style="bun",   weight=0.45, muscle=0.5, height=0.5),
    "mei":   dict(name="Mei",   gender=0.0, age=0.40, race=(1.0, 0.0, 0.0),   skin="#e6bf9c", hair="#0e0b0a", eyes="#2a1a10", style="bob",   weight=0.42, muscle=0.5, height=0.45),
    "kwame": dict(name="Kwame", gender=1.0, age=0.50, race=(0.0, 0.0, 1.0),   skin="#6b4430", hair="#0b0807", eyes="#1e120b", style="buzz",  weight=0.55, muscle=0.65, height=0.6),
}

def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)

def mat(name, color, rough=0.6, metal=0.0, sss=0.0, coat=0.0, vcol=None, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.2)
        b.inputs["Subsurface Scale"].default_value = 0.004
    if coat: b.inputs["Coat Weight"].default_value = coat
    if vcol:
        a = nt.nodes.new("ShaderNodeVertexColor"); a.layer_name = vcol
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs[6].default_value = color
        nt.links.new(a.outputs["Color"], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    if emit:
        b.inputs["Emission Color"].default_value = emit; b.inputs["Emission Strength"].default_value = 1.0
    return m

def weights_of(obj, names):
    idx = {obj.vertex_groups[n].index for n in names if n in obj.vertex_groups}
    w = [0.0] * len(obj.data.vertices)
    for v in obj.data.vertices:
        for g in v.groups:
            if g.group in idx: w[v.index] += g.weight
    return w

def in_group(obj, name, thr=0.5):
    if name not in obj.vertex_groups: return set()
    gi = obj.vertex_groups[name].index
    return {v.index for v in obj.data.vertices for g in v.groups if g.group == gi and g.weight >= thr}

def piece(body, keep, name, offset, material, extra_mods=()):
    """A copy of the body keeping some vertices, pushed out along the normals: clothes that fit."""
    o = body.copy(); o.data = body.data.copy(); o.name = name; bpy.context.collection.objects.link(o)
    for m in list(o.modifiers):
        if m.type == "MASK": o.modifiers.remove(m)
    if o.data.shape_keys:
        # Bake the body shape (gender, ethnicity) into the copy.
        o.shape_key_add(name="__mix", from_mix=True)
        mix = [v.co.copy() for v in o.data.shape_keys.key_blocks["__mix"].data]
        o.active_shape_key_index = 0
        bpy.context.view_layer.objects.active = o
        o.shape_key_clear()
        for v, c in zip(o.data.vertices, mix): v.co = c
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context="VERTS")
    bm.normal_update()
    for v in bm.verts: v.co += v.normal * offset
    bm.to_mesh(o.data); bm.free()
    o.data.materials.clear(); o.data.materials.append(material)
    for mm in extra_mods: mm(o)
    for p in o.data.polygons: p.use_smooth = True
    return o

def bake_shape(o):
    if o.data.shape_keys:
        o.shape_key_add(name="__mix", from_mix=True)
        mix = [v.co.copy() for v in o.data.shape_keys.key_blocks["__mix"].data]
        o.shape_key_clear()
        for v, c in zip(o.data.vertices, mix): v.co = c

def aim(rig, bone, target_dir, roll_axis=None):
    """Turn a bone (world space) so it points along target_dir."""
    pb = rig.pose.bones[bone]
    bpy.context.view_layer.update()
    head = rig.matrix_world @ pb.head; tail = rig.matrix_world @ pb.tail
    cur = (tail - head).normalized(); tgt = Vector(target_dir).normalized()
    q = cur.rotation_difference(tgt)
    rot_world(rig, bone, q.to_matrix().to_4x4())

def rot_world(rig, bone, R):
    pb = rig.pose.bones[bone]
    bpy.context.view_layer.update()
    head = pb.head.copy()  # armature space (rig has no rotation)
    M = Matrix.Translation(head) @ R @ Matrix.Translation(-head)
    pb.matrix = M @ pb.matrix
    bpy.context.view_layer.update()

def turn(rig, bone, axis, deg):
    rot_world(rig, bone, Matrix.Rotation(math.radians(deg), 4, axis))

def bone_head(rig, name):
    bpy.context.view_layer.update(); return rig.matrix_world @ rig.pose.bones[name].head

def bone_tail(rig, name):
    bpy.context.view_layer.update(); return rig.matrix_world @ rig.pose.bones[name].tail

def box(name, size, loc, material, parent=None, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        m = o.modifiers.new("b", "BEVEL"); m.width = bevel; m.segments = 3
    o.data.materials.append(material)
    return o

def skin_like(o, body, rig):
    """Give a small mesh the skeleton weights of the nearest body vertex, so it bends with the body."""
    from mathutils.kdtree import KDTree
    kd = KDTree(len(body.data.vertices))
    for v in body.data.vertices: kd.insert(v.co, v.index)
    kd.balance()
    for g in body.vertex_groups:
        if g.name in rig.data.bones and g.name not in o.vertex_groups: o.vertex_groups.new(name=g.name)
    names = {g.index: g.name for g in body.vertex_groups if g.name in rig.data.bones}
    for v in o.data.vertices:
        _, idx, _ = kd.find(o.matrix_world @ v.co)
        for g in body.data.vertices[idx].groups:
            if g.group in names and g.weight > 0.001: o.vertex_groups[names[g.group]].add([v.index], g.weight, "REPLACE")
    am = o.modifiers.new("Armature", "ARMATURE"); am.object = rig
    # Ride with the skeleton like the body does (the body is the skeleton's child).
    o.parent = rig; o.matrix_parent_inverse = rig.matrix_world.inverted()

def bone_parent(o, rig, bone):
    mw = o.matrix_world.copy()
    o.parent = rig; o.parent_type = "BONE"; o.parent_bone = bone
    bpy.context.view_layer.update()
    o.matrix_world = mw

def build(cid):
    c = CHARS[cid]
    clear()
    macro = {"gender": c["gender"], "age": c["age"], "muscle": c["muscle"], "weight": c["weight"], "proportions": 0.65, "height": c["height"],
             "cupsize": 0.45, "firmness": 0.55, "race": {"asian": c["race"][0], "caucasian": c["race"][1], "african": c["race"][2]}}
    body = HumanService.create_human(macro_detail_dict=macro)
    rig = HumanService.add_builtin_rig(body, "game_engine")
    bpy.context.view_layer.update()
    female = c["gender"] < 0.5

    # --- Materials ---
    skin = mat("Skin", srgb(c["skin"]), rough=0.5, sss=0.08, vcol="tone")
    shirt_m = mat("Shirt", srgb("#f2f3f5"), rough=0.85)
    navy = mat("Navy", srgb("#151b2e"), rough=0.8)
    tie_m = mat("Tie", srgb("#121a3a"), rough=0.75)
    shoe_m = mat("Shoes", srgb("#0b0b0c"), rough=0.25, coat=0.6)
    gold = mat("Gold", srgb("#d9b25a"), rough=0.3, metal=1.0)
    epa_m = mat("Epaulette", srgb("#10131c"), rough=0.6)
    hair_m = mat("Hair", srgb(c["hair"]), rough=0.55)
    eye_w = mat("Eye", (1, 1, 1, 1), rough=0.15, vcol="eye")
    plastic = mat("Headset", srgb("#26282c"), rough=0.4)
    cushion = mat("Cushion", srgb("#121212"), rough=0.9)
    badge = mat("Badge", srgb("#f7f7f7"), rough=0.3)
    wing = mat("Wings", srgb("#d9b25a"), rough=0.25, metal=1.0)

    bake_shape(body)
    n = len(body.data.vertices)
    body_only = in_group(body, "body", 0.5)

    # Skin tone variation: lips a little redder, nails lighter.
    tone = body.data.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    lips = in_group(body, "lips", 0.3); nails = in_group(body, "fingernails", 0.3) | in_group(body, "toenails", 0.3)
    for i in range(n):
        tone.data[i].color = (1.15, 0.78, 0.78, 1) if i in lips else (1.25, 1.2, 1.2, 1) if i in nails else (1, 1, 1, 1)

    # Eyebrows: a darker band of skin above each eye; eyelashes from the helpers.
    brow = srgb(c["hair"])
    for side in (1, -1):
        ev = [body.data.vertices[i].co for i in (in_group(body, "helper-l-eye" if side > 0 else "helper-r-eye", 0.5))]
        if not ev: continue
        ec = sum(ev, Vector()) / len(ev)
        er = max((p - ec).length for p in ev)
        for i in body_only:
            co = body.data.vertices[i].co
            dx = (co.x - ec.x) * side
            if er * 1.25 < co.z - ec.z < er * 2.0 - abs(dx) * 0.25 and -er * 1.2 < dx < er * 1.6 and co.y < ec.y:
                tone.data[i].color = tuple(min(1.0, b / max(srgb(c["skin"])[k], 0.05)) * 0.9 for k, b in enumerate(brow[:3])) + (1,)
    lash_idx = set()
    for g in ("helper-l-eyelashes-1", "helper-l-eyelashes-2", "helper-r-eyelashes-1", "helper-r-eyelashes-2"): lash_idx |= in_group(body, g, 0.5)
    lashes = piece(body, lash_idx, "Lashes", 0.0, mat("Lash", (0.01, 0.01, 0.01, 1), rough=0.6)) if lash_idx else None
    # --- Eyes from the helper eyeballs: white, iris, pupil ---
    eyes_idx = in_group(body, "helper-l-eye", 0.5) | in_group(body, "helper-r-eye", 0.5)
    eyes = piece(body, eyes_idx, "Eyes", 0.0, eye_w)
    ecol = eyes.data.color_attributes.new("eye", "FLOAT_COLOR", "POINT")
    iris = srgb(c["eyes"])
    for side in (1, -1):
        vs = [v for v in eyes.data.vertices if v.co.x * side > 0]
        if not vs: continue
        cen = sum((v.co for v in vs), Vector()) / len(vs)
        front = min(vs, key=lambda v: v.co.y).co
        r = (cen - front).length
        for v in vs:
            d = (v.co - front).length / max(r, 1e-6)
            ecol.data[v.index].color = (0.02, 0.02, 0.02, 1) if d < 0.22 else iris if d < 0.5 else (0.92, 0.9, 0.88, 1)

    # --- Clothes from the skeleton's weights ---
    W = lambda names: weights_of(body, names)
    torso = W(["spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "neck_01", "pelvis"])
    uarm = W(["upperarm_l", "upperarm_r"])
    larm = W(["lowerarm_l", "lowerarm_r"])
    legs = W(["thigh_l", "thigh_r", "calf_l", "calf_r", "pelvis"])
    feet = W(["foot_l", "foot_r", "ball_l", "ball_r"])
    neck = W(["neck_01", "head"])
    zs = [v.co.z for v in body.data.vertices]
    # The collar sits at the base of the neck: the joint between neck and chest.
    neck_z = (rig.matrix_world @ rig.data.bones["neck_01"].head_local).z
    belt_z = (rig.matrix_world @ rig.data.bones["pelvis"].head_local).z + 0.07
    shirt_idx = {i for i in body_only if (torso[i] + uarm[i] > 0.45 or (larm[i] > 0.3 and uarm[i] > 0.05)) and zs[i] < neck_z - 0.006 and zs[i] > belt_z - 0.06 and neck[i] < 0.85}
    pants_idx = {i for i in body_only if legs[i] > 0.45 and zs[i] < belt_z + 0.005 and feet[i] < 0.5}
    shoe_idx = {i for i in body_only if feet[i] > 0.35 or (zs[i] < 0.09)}
    shirt = piece(body, shirt_idx, "Shirt", 0.007, shirt_m)
    # A shirt doesn't show what's under it: smooth the chest.
    for g in ("nipple", "nippleTip"):
        if g in shirt.vertex_groups:
            sm = shirt.modifiers.new("smooth_" + g, "SMOOTH"); sm.vertex_group = g; sm.factor = 1.0; sm.iterations = 30
            shirt.modifiers.move(len(shirt.modifiers) - 1, 0)
    ss = shirt.modifiers.new("sub", "SUBSURF"); ss.levels = 1; ss.render_levels = 1
    # A real shirt collar: fitted to the neck's cross-section, standing up and folded, open at the front.
    nk = rig.matrix_world @ rig.data.bones["neck_01"].head_local
    sl = [body.data.vertices[i].co for i in body_only if abs(body.data.vertices[i].co.z - (neck_z + 0.012)) < 0.006]
    collar = None
    if sl:
        cx = sum(p.x for p in sl) / len(sl); cy = sum(p.y for p in sl) / len(sl)
        me = bpy.data.meshes.new("Collar"); bm = bmesh.new(); rows = []
        angs = [a for a in range(-150, 151, 6)]  # 0 = back (+Y); front (±180) left open
        for a in angs:
            th = math.radians(a)
            d = Vector((math.sin(th), math.cos(th), 0))
            r = max((Vector((p.x - cx, p.y - cy, 0)).dot(d) for p in sl), default=0.06)
            front = abs(a) > 120
            z0 = neck_z - 0.004 - (0.03 * (abs(a) - 120) / 30 if front else 0)
            base = Vector((cx, cy, 0)) + d * (r + 0.011)
            rows.append([bm.verts.new(base + d * 0.004 + Vector((0, 0, z0 - 0.012))), bm.verts.new(base + d * 0.004 + Vector((0, 0, neck_z + 0.032))), bm.verts.new(base + d * 0.02 + Vector((0, 0, neck_z + 0.006)))])
        for a_, b_ in zip(rows, rows[1:]):
            bm.faces.new((a_[0], b_[0], b_[1], a_[1])); bm.faces.new((a_[1], b_[1], b_[2], a_[2]))
        bm.to_mesh(me); bm.free()
        collar = bpy.data.objects.new("Collar", me); bpy.context.collection.objects.link(collar)
        me.materials.append(shirt_m)
        so = collar.modifiers.new("t", "SOLIDIFY"); so.thickness = 0.0025
        sb = collar.modifiers.new("s", "SUBSURF"); sb.levels = 1; sb.render_levels = 2
        for p in me.polygons: p.use_smooth = True
    pants = piece(body, pants_idx, "Trousers", 0.008, navy)
    shoes = piece(body, shoe_idx, "Shoes", 0.009, shoe_m)
    for o in (shirt, pants, shoes):
        s = o.modifiers.new("thick", "SOLIDIFY"); s.thickness = 0.003; s.offset = 1
        o.modifiers.move(len(o.modifiers) - 1, 0)

    # --- Hair ---
    hair_idx = in_group(body, "scalp", 0.3)
    hair = None
    if hair_idx and c["style"] != "none":
        off = {"buzz": 0.0025, "short": 0.006, "bun": 0.008, "bob": 0.01}[c["style"]]
        hair = piece(body, hair_idx, "Hair", off, hair_m)
        s = hair.modifiers.new("thick", "SOLIDIFY"); s.thickness = 0.004
        sub = hair.modifiers.new("sub", "SUBSURF"); sub.levels = 1; sub.render_levels = 2
    hb = bone_head(rig, "head"); ht = bone_tail(rig, "head")
    head_len = (ht - hb).length
    if c["style"] == "bun":
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.045, location=(0, hb.y + 0.095, hb.z + head_len * 0.35))
        bun = bpy.context.active_object; bun.name = "Bun"; bun.scale = (1.15, 0.85, 0.9); bun.data.materials.append(hair_m)
        bpy.ops.object.shade_smooth()
    if c["style"] == "bob":
        # A chin-length bob: the back and sides of the head down to the jaw, pushed out like hair.
        headw = weights_of(body, ["head"])
        ears_all = [body.data.vertices[i].co for i in in_group(body, "ears", 0.3)]
        ear_front = min(p.y for p in ears_all) if ears_all else hb.y
        mouth_z = min((body.data.vertices[i].co.z for i in in_group(body, "lips", 0.3)), default=hb.z)
        bob_idx = {i for i in body_only if headw[i] > 0.5 and body.data.vertices[i].co.y > ear_front - 0.012 and body.data.vertices[i].co.z > mouth_z - 0.035} | hair_idx
        if hair: bpy.data.objects.remove(hair, do_unlink=True); hair = None
        bob = piece(body, bob_idx, "Bob", 0.014, hair_m)
        so = bob.modifiers.new("t", "SOLIDIFY"); so.thickness = 0.01
        sb = bob.modifiers.new("s", "SUBSURF"); sb.levels = 1; sb.render_levels = 2

    # --- Tie, epaulettes, wings, ID badge (rest pose, then follow the skeleton) ---
    front_mid = [v for v in body.data.vertices if v.index in body_only and abs(v.co.x) < 0.012 and belt_z + 0.03 < v.co.z < neck_z]
    if front_mid:
        chest_front = min(front_mid, key=lambda v: v.co.y).co
    # The tie hangs from the collar down the front of the shirt.
    tie_pts = []
    steps = 14
    for k in range(steps + 1):
        z = neck_z - 0.01 - k * (neck_z - belt_z - 0.01) / steps
        near = [v.co for v in body.data.vertices if v.index in body_only and abs(v.co.x) < 0.02 and abs(v.co.z - z) < 0.012]
        if near: tie_pts.append(Vector((0, min(p.y for p in near) - 0.012, z)))
    tie = None
    if len(tie_pts) > 3:
        me = bpy.data.meshes.new("Tie"); bm = bmesh.new()
        rows = []
        for k, p in enumerate(tie_pts):
            t = k / (len(tie_pts) - 1)
            w = 0.02 if k == 0 else 0.03 + 0.03 * t
            rows.append([bm.verts.new(p + Vector((-w, 0, 0))), bm.verts.new(p + Vector((w, 0, 0)))])
        tip = bm.verts.new(tie_pts[-1] + Vector((0, -0.002, -0.05)))
        for a, b in zip(rows, rows[1:]): bm.faces.new((a[0], a[1], b[1], b[0]))
        bm.faces.new((rows[-1][0], rows[-1][1], tip))
        bm.to_mesh(me); bm.free()
        tie = bpy.data.objects.new("Tie", me); bpy.context.collection.objects.link(tie)
        s = tie.modifiers.new("t", "SOLIDIFY"); s.thickness = 0.006
        me.materials.append(tie_m)
        # Knot
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.016, location=tie_pts[0] + Vector((0, -0.004, 0.006)))
        knot = bpy.context.active_object; knot.name = "Knot"; knot.scale = (1.0, 0.6, 1.1); knot.data.materials.append(tie_m)
        bpy.ops.object.shade_smooth()
    # Epaulettes with three gold stripes (first officer).
    epas = []
    for side, cl, ua in ((1, "clavicle_l", "upperarm_l"), (-1, "clavicle_r", "upperarm_r")):
        a = rig.matrix_world @ rig.data.bones[ua].head_local; b = rig.matrix_world @ rig.data.bones[cl].head_local
        top = [v.co for v in body.data.vertices if v.index in body_only and abs(v.co.x - (a.x * 0.65 + b.x * 0.35)) < 0.02 and abs(v.co.y - a.y) < 0.03]
        z = max(p.z for p in top) + 0.009 if top else a.z + 0.05
        mid = Vector((a.x * 0.62 + b.x * 0.38, a.y, z))
        dirv = (a - b); dirv.z = 0; dirv.normalize()
        e = box(f"Epaulette_{side}", (0.11, 0.05, 0.006), mid, epa_m, bevel=0.002)
        e.rotation_euler.z = math.atan2(dirv.y, dirv.x)
        epas.append(e)
        for k in range(3):
            g = box(f"Stripe_{side}_{k}", (0.006, 0.048, 0.0025), mid + dirv * (0.022 + 0.012 * k) + Vector((0, 0, 0.004)), gold)
            g.rotation_euler.z = e.rotation_euler.z
            epas.append(g)
    # Pilot wings and a name badge on the shirt.
    chest_z = neck_z - 0.11
    for (x, w, h, m, nm) in ((0.085, 0.07, 0.014, wing, "Wings"), (-0.085, 0.06, 0.018, badge, "Badge")):
        pts = [v.co for v in body.data.vertices if v.index in body_only and abs(v.co.x - x) < 0.015 and abs(v.co.z - chest_z) < 0.015]
        if pts:
            p = min(pts, key=lambda q: q.y)
            o = box(nm, (w, 0.004, h), Vector((x, p.y - 0.012, chest_z)), m, bevel=0.001)
            o.rotation_euler.x = math.radians(-8)
            epas.append(o)

    # --- Headset: band over the head, ear cups, mic boom ---
    ears_idx = in_group(body, "ears", 0.3)
    ear = [v.co for v in body.data.vertices if v.index in ears_idx]
    hs = []
    if ear:
        er = [p for p in ear if p.x < 0]; el = [p for p in ear if p.x > 0]
        cr = sum(er, Vector()) / len(er); cl = sum(el, Vector()) / len(el)
        for cc, sgn in ((cr, -1), (cl, 1)):
            bpy.ops.mesh.primitive_cylinder_add(radius=0.036, depth=0.03, vertices=40, location=cc + Vector((sgn * 0.022, 0.0, 0.004)), rotation=(0, math.radians(90), 0))
            cup = bpy.context.active_object; cup.data.materials.append(plastic)
            b = cup.modifiers.new("b", "BEVEL"); b.width = 0.006; b.segments = 3; hs.append(cup)
        top_z = max(v.co.z for v in body.data.vertices) + 0.012 + (0.01 if c["style"] in ("bun", "bob") else 0)
        mid = (cr + cl) / 2
        rx = (cl.x - cr.x) / 2 + 0.028
        bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=0.012, major_segments=64, minor_segments=12, location=(mid.x, mid.y + 0.004, (cr.z + cl.z) / 2 + 0.004), rotation=(math.radians(90), 0, 0))
        band = bpy.context.active_object; band.scale = (rx, top_z - (cr.z + cl.z) / 2, 1)
        bpy.ops.object.transform_apply(scale=True)
        bm = bmesh.new(); bm.from_mesh(band.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01 * 0], context="VERTS") if False else None
        bm.free()
        # keep only the upper half of the ring
        bpy.context.view_layer.update()
        bm = bmesh.new(); bm.from_mesh(band.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.006], context="VERTS")
        bm.to_mesh(band.data); bm.free()
        band.scale = (1, 1.0, 1.0); band.data.materials.append(plastic); band.modifiers.new("s", "SUBSURF").levels = 1
        hs.append(band)
        # Mic boom from the left cup forward to the mouth.
        mouth = [v.co for v in body.data.vertices if v.index in lips]
        if mouth:
            m0 = sum(mouth, Vector()) / len(mouth)
            start = cl + Vector((0.03, -0.01, -0.012)); end = m0 + Vector((0.03, -0.022, 0.0))
            curve = bpy.data.curves.new("Boom", "CURVE"); curve.dimensions = "3D"; curve.bevel_depth = 0.0035; curve.bevel_resolution = 3
            sp = curve.splines.new("BEZIER"); sp.bezier_points.add(1)
            p0, p1 = sp.bezier_points
            p0.co = start; p0.handle_right = start + Vector((0.005, -0.05, 0)); p0.handle_left = start - Vector((0, -0.02, 0))
            p1.co = end; p1.handle_left = end + Vector((0.03, 0.01, 0)); p1.handle_right = end - Vector((0.02, 0, 0))
            boom = bpy.data.objects.new("Boom", curve); bpy.context.collection.objects.link(boom); curve.materials.append(plastic)
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.009, location=end + Vector((-0.004, 0, 0)))
            micb = bpy.context.active_object; micb.scale = (1.4, 1, 1); micb.data.materials.append(cushion); hs += [boom, micb]

    # --- Skin everything to the skeleton ---
    body.data.materials.clear(); body.data.materials.append(skin)
    for p in body.data.polygons: p.use_smooth = True
    for o in (shirt, pants, shoes, eyes) + ((hair,) if hair else ()) + ((lashes,) if lashes else ()):
        if not any(m.type == "ARMATURE" for m in o.modifiers):
            am = o.modifiers.new("Armature", "ARMATURE"); am.object = rig
    # Small rigid parts ride the nearest bone.
    for o in bpy.data.objects:
        nm = o.name
        if nm.startswith(("Epaulette_1", "Stripe_1_")): bone_parent(o, rig, "clavicle_l")
        elif nm.startswith(("Epaulette_-1", "Stripe_-1_")): bone_parent(o, rig, "clavicle_r")
        elif nm in ("Wings", "Badge", "Knot"): bone_parent(o, rig, "spine_03")
        elif nm in ("Bun", "Boom") or o in hs: bone_parent(o, rig, "head")
    if tie: skin_like(tie, body, rig)
    if collar: skin_like(collar, body, rig)

    # --- Seat him/her: the first officer's seat, glancing across at the captain ---
    # Posing only needs the skeleton: switch the meshes' modifiers off meanwhile (much faster).
    _mods = [(m, m.show_viewport) for o in bpy.data.objects for m in getattr(o, "modifiers", [])]
    for m, _ in _mods: m.show_viewport = False
    for b in rig.pose.bones: b.rotation_mode = "QUATERNION"
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    turn(rig, "spine_01", X, -6)
    for s in ("l", "r"):
        sx = 1 if s == "l" else -1
        aim(rig, f"thigh_{s}", (0.06 * sx, -1.0, 0.06))
        aim(rig, f"calf_{s}", (0.03 * sx, -0.35, -1.0))
        aim(rig, f"foot_{s}", (0.0, -1.0, -0.15))
        aim(rig, f"upperarm_{s}", (0.18 * sx, -0.32, -1.0))
    # Right hand on the side-stick armrest / thigh; left hand resting on the knee nearest the captain.
    aim(rig, "lowerarm_r", (-0.05, -1.0, -0.18))
    aim(rig, "lowerarm_l", (-0.12, -1.0, -0.3))
    aim(rig, "hand_r", (-0.02, -1.0, -0.35))
    aim(rig, "hand_l", (-0.1, -1.0, -0.45))
    for s in ("l", "r"):
        for f in ("index", "middle", "ring", "pinky"):
            for k in ("01", "02", "03"):
                turn(rig, f"{f}_{k}_{s}", X, 14)
    # Looking at the captain (on his/her left, +X) with a slight nod.
    turn(rig, "neck_01", Z, 14)
    turn(rig, "head", Z, 16)
    turn(rig, "head", X, 4)
    bpy.context.view_layer.update()

    for m, v in _mods: m.show_viewport = v
    # Sit on the cushion: lowest point of the thighs = seat top.
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg); me = ev.to_mesh()
    thighw = weights_of(body, ["thigh_l", "thigh_r", "pelvis"])
    seat_z = min((ev.matrix_world @ v.co).z for v in me.vertices if thighw[v.index] > 0.5)
    back_y = max((ev.matrix_world @ v.co).y for v in me.vertices if weights_of(body, ["spine_02", "spine_03"])[v.index] > 0.5) if False else None
    pel = bone_head(rig, "pelvis")
    ev.to_mesh_clear()
    lift = 0.47 - seat_z
    rig.location.z += lift
    bpy.context.view_layer.update()

    # --- Flight deck: windows with sky, glare shield, lit displays, pedestal with thrust levers ---
    seat_c = mat("SeatFabric", srgb("#3a3f48"), rough=0.95)
    leather = mat("SeatLeather", srgb("#2a2d33"), rough=0.5)
    frame = mat("Frame", srgb("#5b6068"), rough=0.55)
    dark = mat("DarkPanel", srgb("#2a2e35"), rough=0.7)
    trim = mat("Trim", srgb("#c9ccd1"), rough=0.5)
    sky = mat("Sky", srgb("#8fbfff"), rough=0.0, emit=srgb("#bfe0ff"))
    px, py = pel.x, pel.y
    # Seat
    box("Cushion", (0.52, 0.52, 0.1), (px, py - 0.12, 0.41), seat_c, bevel=0.035)
    back = box("Backrest", (0.52, 0.12, 0.8), (px, py + 0.21, 0.86), seat_c, bevel=0.04); back.rotation_euler.x = math.radians(-9)
    box("BackShell", (0.56, 0.05, 0.84), (px, py + 0.29, 0.86), leather, bevel=0.02).rotation_euler.x = math.radians(-9)
    box("Headrest", (0.32, 0.1, 0.2), (px, py + 0.28, 1.38), seat_c, bevel=0.035)
    box("ArmrestR", (0.07, 0.4, 0.05), (px - 0.3, py - 0.06, 0.66), leather, bevel=0.018)
    box("ArmrestL", (0.07, 0.4, 0.05), (px + 0.3, py - 0.06, 0.66), leather, bevel=0.018)
    box("SeatBase", (0.4, 0.5, 0.36), (px, py - 0.1, 0.18), dark, bevel=0.02)
    # Side wall and side window (the first officer's side, -X)
    box("SideWallLow", (0.06, 2.2, 0.95), (px - 0.62, py - 0.3, 0.48), frame)
    box("SideConsole", (0.18, 1.0, 0.08), (px - 0.52, py - 0.55, 0.72), dark, bevel=0.01)
    box("SideWindow", (0.02, 0.95, 0.5), (px - 0.64, py - 0.55, 1.28), sky)
    box("SideWallHigh", (0.06, 2.2, 0.5), (px - 0.62, py - 0.3, 1.82), frame)
    box("WinPostBack", (0.08, 0.08, 0.6), (px - 0.6, py - 0.04, 1.3), frame, bevel=0.01)
    box("WinPostFront", (0.08, 0.08, 0.6), (px - 0.6, py - 1.04, 1.3), frame, bevel=0.01)
    # Front windshield and posts
    box("Windshield", (2.6, 0.02, 0.55), (px + 0.5, py - 1.42, 1.42), sky)
    for dx in (-0.62, 0.5, 1.62):
        p = box("Post", (0.08, 0.08, 0.62), (px + dx, py - 1.38, 1.42), frame, bevel=0.01); p.rotation_euler.x = math.radians(-20)
    box("Roof", (2.6, 1.8, 0.06), (px + 0.5, py - 0.5, 1.76), frame)
    # Glare shield with the autopilot panel (FCU)
    box("GlareShield", (2.3, 0.42, 0.1), (px + 0.5, py - 1.12, 1.14), dark, bevel=0.03)
    box("FCU", (0.9, 0.06, 0.1), (px + 0.5, py - 0.92, 1.12), mat("FCU", srgb("#3a3f48"), rough=0.6), bevel=0.01)
    lcd = mat("LCD", srgb("#1a1205"), rough=0.3, emit=srgb("#ffb347"))
    for dx in (0.18, 0.36, 0.64, 0.82):
        box("FCUdigits", (0.09, 0.01, 0.025), (px + dx, py - 0.892, 1.13), lcd)
    box("MainPanel", (2.3, 0.1, 0.55), (px + 0.5, py - 1.05, 0.8), dark)
    # Displays with flight instruments drawn in code (attitude, speed and altitude tapes; navigation)
    def display_image(kind, name):
        from PIL import Image, ImageDraw
        W = 400; im = Image.new("RGB", (W, W), (8, 10, 14)); d = ImageDraw.Draw(im)
        if kind == "pfd":
            d.rectangle([60, 40, 340, 360], fill=(40, 120, 220)); d.polygon([(60, 210), (340, 190), (340, 360), (60, 360)], fill=(140, 90, 40))
            d.line([(60, 210), (340, 190)], fill=(255, 255, 255), width=3)
            for k in range(-3, 4):
                y = 200 + k * 30; d.line([(170, y), (230, y)], fill=(255, 255, 255), width=2)
            d.line([(130, 200), (180, 200)], fill=(255, 220, 0), width=6); d.line([(220, 200), (270, 200)], fill=(255, 220, 0), width=6)
            d.rectangle([5, 40, 55, 360], fill=(70, 70, 80)); d.rectangle([345, 40, 395, 360], fill=(70, 70, 80))
            for y in range(50, 360, 25): d.line([(40, y), (55, y)], fill=(255, 255, 255), width=2); d.line([(345, y), (360, y)], fill=(255, 255, 255), width=2)
            d.rectangle([5, 185, 55, 215], outline=(255, 220, 0), width=3); d.rectangle([345, 185, 395, 215], outline=(255, 220, 0), width=3)
            d.rectangle([60, 4, 340, 34], fill=(0, 0, 0)); d.text((140, 12), "SPEED  ALT  NAV", fill=(0, 255, 120))
        else:
            d.ellipse([60, 80, 340, 360], outline=(255, 255, 255), width=2)
            d.polygon([(200, 300), (190, 330), (210, 330)], fill=(255, 220, 0))
            pts = [(200, 315), (215, 250), (260, 190), (280, 120), (300, 60)]
            d.line(pts, fill=(0, 255, 120), width=4)
            for p in pts[1:]: d.polygon([(p[0], p[1] - 7), (p[0] + 7, p[1]), (p[0], p[1] + 7), (p[0] - 7, p[1])], outline=(255, 255, 255))
            d.rectangle([0, 0, W, 30], fill=(0, 0, 0)); d.text((10, 10), "GS 248  TAS 252        EGCC  42NM", fill=(255, 255, 255))
        path = f"/tmp/cp/out/{name}.png"; im.save(path); return path
    for k, (dx, kind) in enumerate(((-0.27, "pfd"), (-0.02, "nd"), (0.98, "nd"), (1.23, "pfd"), (0.5, "nd"))):
        img = bpy.data.images.load(display_image(kind, f"disp{k}"))
        m = bpy.data.materials.new(f"Disp{k}"); m.use_nodes = True; nt = m.node_tree
        for nd in list(nt.nodes):
            if nd.type == "BSDF_PRINCIPLED": nt.nodes.remove(nd)
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img
        em = nt.nodes.new("ShaderNodeEmission"); em.inputs["Strength"].default_value = 1.6
        nt.links.new(tex.outputs["Color"], em.inputs["Color"]); nt.links.new(em.outputs["Emission"], nt.nodes["Material Output"].inputs["Surface"])
        bpy.ops.mesh.primitive_plane_add(size=0.2, location=(px + dx, py - 0.998, 0.86 if k < 4 else 0.62), rotation=(math.radians(90), 0, 0))
        dsp = bpy.context.active_object; dsp.data.materials.append(m)
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.uv.unwrap() if False else None; bpy.ops.object.mode_set(mode="OBJECT")
    # Pedestal between the seats with thrust levers
    box("Pedestal", (0.34, 1.0, 0.7), (px + 0.5, py - 0.6, 0.35), dark, bevel=0.02)
    box("PedestalTop", (0.34, 0.6, 0.06), (px + 0.5, py - 0.75, 0.73), mat("PedTop", srgb("#3d424a"), rough=0.6), bevel=0.01)
    for dx in (-0.06, 0.06):
        lev = box("Lever", (0.03, 0.03, 0.16), (px + 0.5 + dx, py - 0.78, 0.82), trim, bevel=0.008); lev.rotation_euler.x = math.radians(25)
        box("LeverHead", (0.09, 0.04, 0.035), (px + 0.5 + dx, py - 0.82, 0.9), mat("LeverBlack", srgb("#111111"), rough=0.4), bevel=0.01)
    box("BackWall", (3.0, 0.06, 2.0), (px + 0.5, py + 0.75, 1.0), mat("Bulkhead", srgb("#4a4f57"), rough=0.8))
    box("Floor", (3.0, 2.6, 0.02), (px + 0.5, py - 0.4, 0.0), mat("Floor", srgb("#1d1f23"), rough=0.9))

    # --- Light and camera (from the captain's seat) ---
    w = bpy.data.worlds.new("Sky"); bpy.context.scene.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = srgb("#bcd8f5"); w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35
    hd = bone_head(rig, "head")
    def area(loc, energy, size, aim_at, color=(1, 1, 1)):
        bpy.ops.object.light_add(type="AREA", location=loc); L = bpy.context.active_object
        L.data.energy = energy; L.data.size = size; L.data.color = color
        L.rotation_euler = (L.location - aim_at).to_track_quat("Z", "Y").to_euler(); return L
    # Daylight through the side window and windshield, a soft fill from the captain's side, the displays' glow.
    area(Vector((px - 0.9, py - 0.55, 1.35)), 70, 0.9, Vector((px, py, hd.z - 0.1)), (1.0, 0.97, 0.93))
    area(Vector((px + 0.2, py - 1.6, 1.5)), 60, 1.6, Vector((px, py, hd.z - 0.2)), (0.92, 0.96, 1.0))
    area(Vector((px + 1.3, py - 0.2, 1.4)), 18, 1.2, Vector((px, py, hd.z)), (1.0, 0.95, 0.9))
    target = Vector((px - 0.03, py - 0.05, hd.z - 0.2))
    bpy.ops.object.camera_add(location=(px + 1.02, py - 0.55, hd.z + 0.03)); cam = bpy.context.active_object
    cam.rotation_euler = (cam.location - target).to_track_quat("Z", "Y").to_euler(); cam.data.lens = 26
    bpy.context.scene.camera = cam

    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(os.environ.get("SAMPLES", "48")); sc.cycles.use_denoising = True
    sc.render.resolution_x = int(os.environ.get("RX", "1200")); sc.render.resolution_y = int(os.environ.get("RY", "900"))
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.filepath = f"{OUT}/{cid}.png"
    bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/{cid}.blend")
    if os.environ.get("RENDER", "1") == "1":
        bpy.ops.render.render(write_still=True)
    print("DONE", cid)

if __name__ == "__main__":
    build(sys.argv[-1])
