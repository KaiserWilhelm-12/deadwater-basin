"""Cast specs for the MPFB build. Colours are sRGB hex multiplied onto the stock (CC0) clothes textures; None keeps the stock look.
Originality: none of these recreates the reference figures (no white tee + jeans woman, no grey-bearded cap + backpack man)."""
CAST = {
 'marlow':  dict(macros=dict(gender=1.0, age=0.62, muscle=0.5, weight=0.45, proportions=0.5, height=0.55, race=dict(asian=0.1, caucasian=0.8, african=0.1)),
                 skin='middleage_caucasian_male', hair='short03', brows='eyebrow007', lashes=None,
                 clothes=[('toigo_fisherman_sweater', 0x8c9fb4), ('toigo_wool_pants', 0x8a8070), ('culturalibre_male_boots', 0x6a5848)], kind='human'),
 'ines':    dict(macros=dict(gender=0.0, age=0.5, muscle=0.35, weight=0.4, proportions=0.5, height=0.4, race=dict(asian=0.2, caucasian=0.6, african=0.2)),
                 skin='young_caucasian_female2', hair='ponytail01', brows='eyebrow003', lashes='eyelashes02',
                 clothes=[('joepal_crude_t-shirt_female', 0x4f8f8a), ('cortu_cargo_pants', 0x8a9070), ('shoes03', 0x6a6a6a)], kind='human'),
 'fisherman': dict(macros=dict(gender=1.0, age=0.7, muscle=0.5, weight=0.6, proportions=0.5, height=0.5, race=dict(asian=0.1, caucasian=0.8, african=0.1)),
                 skin='old_caucasian_male', hair='short01', brows='eyebrow010', lashes=None,
                 clothes=[('toigo_fisherman_sweater', 0xd0b860), ('toigo_wool_pants', 0x6a7a68), ('culturalibre_male_boots', 0x504a40)], kind='zombie', decay=1, skin_tint=0x9aa890),
}
