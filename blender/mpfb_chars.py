"""Cast specs for the MPFB build. Colours are sRGB hex multiplied onto the stock (CC0) clothes textures; None keeps the stock look.
Originality: none of these recreates the reference figures (no white tee + jeans woman, no grey-bearded cap + backpack man)."""
CAST = {
 'marlow':  dict(macros=dict(gender=1.0, age=0.62, muscle=0.5, weight=0.45, proportions=0.5, height=0.55, race=dict(asian=0.1, caucasian=0.8, african=0.1)),
                 skin='middleage_caucasian_male', skin_col=0xd9a98a, hair_col=0x4a3426, stubble=True, hair='short03', brows='eyebrow007', lashes=None,
                 clothes=[('toigo_fisherman_sweater', 0xd0a63c), ('toigo_wool_pants', 0x47525e), ('culturalibre_male_boots', 0x3a2e26)], kind='human'),
 'ines':    dict(macros=dict(gender=0.0, age=0.5, muscle=0.35, weight=0.4, proportions=0.5, height=0.4, race=dict(asian=0.2, caucasian=0.6, african=0.2)),
                 skin='young_caucasian_female2', skin_col=0xe0b497, hair_col=0x8a4a2a, hair='ponytail01', brows='eyebrow003', lashes='eyelashes02',
                 clothes=[('joepal_crude_t-shirt_female', 0x3fa39b), ('cortu_cargo_pants', 0x6b6a4a), ('shoes03', 0xd8d8d0)], kind='human'),
 'fisherman': dict(macros=dict(gender=1.0, age=0.7, muscle=0.5, weight=0.6, proportions=0.5, height=0.5, race=dict(asian=0.1, caucasian=0.8, african=0.1)),
                 skin='old_caucasian_male', skin_col=0xa7b59c, hair_col=0x6a6a62, hair='short01', brows='eyebrow010', lashes=None,
                 clothes=[('toigo_fisherman_sweater', 0xb8a030), ('toigo_wool_pants', 0x3d4a3c), ('culturalibre_male_boots', 0x2a2a26)], kind='zombie', decay=1, skin_tint=0x9aa890),
}
