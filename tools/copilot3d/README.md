# Glidepath copilot characters (3D)

Our own first officers, built from MakeHuman (CC0) bodies in Blender: Omar, Sofia, Mei, Kwame.
Each wears a white uniform shirt with collar and tie, epaulettes with three stripes, pilot wings,
trousers, shoes and a headset with a mic boom, and sits in the right seat looking across at the captain.
Skeleton: MakeHuman "game_engine" rig (52 bones), so the same animations work for every character.

## Build

    pip install --break-system-packages bpy            # Blender as a Python module
    # MakeHuman for Blender (MPFB2, CC0) installed as a Blender extension (user_default/mpfb)
    python3 build.py omar      # out/omar.blend and out/omar.png (SAMPLES, RX, RY, RENDER=0 to skip the picture)

The flight deck in the pictures is a stand-in for rendering only. In MSFS the character goes in the
aircraft's own cockpit.
