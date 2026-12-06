cd /c/Deadwater/assets/packs
B=https://files.makehumancommunity.org/asset_packs
for p in makehuman_system_assets/makehuman_system_assets_cc0 shirts01/shirts01_cc0 pants01/pants01_cc0 hats01/hats01_cc0 hats02/hats02_cc0 equipment01/equipment01_cc0 shoes01/shoes01_cc0 hair01/hair01_cc0; do
  f=$(basename $p).zip; curl -sSL -f -o $f "$B/$p.zip" && echo "done $f $(stat -c %s $f)" >> dl.log || echo "FAIL $f" >> dl.log
done
echo ALLDONE >> dl.log
