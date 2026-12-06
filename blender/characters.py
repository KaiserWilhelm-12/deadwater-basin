"""Looks mirrored from src/anim/look.ts (slice: one survivor, one infected)."""
CHARS = {
 'marlow': dict(height=1.04, girth=1.0, skin=0xe2c298, hair=0x3a2e24, shirt=0x6b7a52, shirt2=0x6b7a52, pants=0x39424b, shoes=0x2a2a2a, outfit='coat', headgear='beanie', hatColor=0x2f4a5a, beard=True, mask=False, decay=0, kind='human', pack=0x4a5a3a, pack2=0x8a7a52),
 'ines': dict(height=0.97, girth=0.92, skin=0xd8a98a, hair=0x5a3a2a, long=True, shirt=0x4fa3a0, shirt2=0xe9eef0, pants=0x3a4650, shoes=0xdddddd, outfit='scrubs', headgear='none', hatColor=0, beard=False, mask=False, decay=0, kind='human'),
 'fisherman': dict(height=1.0, girth=1.0, skin=0x9aa690, hair=0x6a6a64, shirt=0x9a8a3a, shirt2=0x9a8a3a, pants=0x3a4a3a, shoes=0x222a22, outfit='slicker', headgear='souwester', hatColor=0x8a7a2e, beard=True, mask=False, decay=1, kind='zombie'),
}
# game-world facing angle (atan2(dy,dx)) for the 5 rendered screen directions; the other 3 are mirrored in game
DIRS = {'S': 45, 'SE': 0, 'E': -45, 'NE': -90, 'N': -135}
