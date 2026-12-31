# Z30 Studio

基于 [Wonder Lantern Z30 v0.9.0](https://github.com/WonderLantern/wonder-lantern-z30/tree/7178e8765d1e39db5db27f49543230b18dcab95c) 的非官方实验分支，包含电脑模拟器 0.3 和设备端扩展 0.4。

**仅完成离线验证，未在相机上测试。** 本分支不提供尼康固件、加载器镜像或可安装补丁。设备端仅面向 Z30 C 1.20 和匹配的 Wonder Lantern 2.5 加载器。原厂 C 1.11 不支持直接运行此扩展。

## 先试电脑模拟器

在仓库根目录运行以下命令。模拟器不需要相机、存储卡或固件文件。

```sh
python3 studio/src/build.py
node studio/src/test-battery.js
```

用浏览器打开生成的 `studio/Z30-Studio.html`。点「机身模拟」预览取景界面，按 B 查看电池详情。可重播瞬时压降、低电量波动和持续下降，对照开启和关闭防跳动时的曲线。电脑暗房能读取本地照片的 EXIF 并导出带参数水印的副本。

六套配方依次为晴日负片、青瓷、海港电影、旧时光、蓝调夜色和银盐黑白。若需在电脑生成配方文件，先构建模拟器，再用 Node.js 18+ 和装有 NumPy 的 Python 运行以下命令。

```sh
node studio/src/export.js
python3 studio/src/make_looks.py
```

生成的色表位于 `studio/Color` 和 `studio/Camera/Z30/LUT`。色表不含颗粒和柔焦。修改配方后请使用新的输出目录或先备份旧文件，转换脚本会保留已存在的 YF4。

## 设备端改动

- 共用取景图标绘制入口，协调电量、水平仪、对焦距离和加载提示。电压或界面不符合条件时保留原厂绘制。
- 按电压曲线估算电量。图标重绘时最短采样间隔 500 ms，五次取中位数，1% 变化再次确认。即时估算 ≤20% 时告警，连续三次恢复到 ≥23% 且显示值达标后才解除。超过 15 秒的取景样本失效。
- **Status → Battery >** 按 OK 进入电池详情，查看电压、估算值、取景显示、警告和样本年龄。该页不推算电池寿命。
- 拍照模式把 Fn2 指派给 Photo LUT 后，单按循环有效槽位和 OFF。六个槽位与名称匹配时自动联动颗粒和柔焦，切出后恢复之前的手动设置。Fn1 保留原有拨轮操作。
- 机内保留日期时间戳。完整曝光参数水印仅在电脑端实现。尚未验证机内逐张曝光数据，连拍性能、耗电、图层重绘和实际成片也需实机确认。

## 离线复测

在仓库根目录工作。测试环境为 Python 3.12、keystone-engine 0.9.2、unicorn 2.1.4 和 capstone 5.0.9。设备端测试需要自行提供匹配的本地文件。环境变量 `STOCK` 指向原厂 Z_30_0120.bin，`KIT` 指向含 EG209020.BIN 与 EG209020.json 的本地目录。使用新的本地构建目录。

```sh
export PYTHONPATH="$PWD/src:$PWD/tools"
python3 tools/studio_offline.py "$STOCK" "$KIT" ./offline-local
python3 tools/studio_verify.py "$STOCK" "$KIT" ./offline-local/WL.PATCH ./studio/Camera/Z30/LUT
node tools/studio_vectors.js studio/src/battery.js | cmp - tools/studio_vectors.json
```

13 项组合测试覆盖显示回退、低压与恢复、时钟回绕、按键分配、切换失败、配方恢复等场景，包含 1,416 组桌面电量参考数据。ARM 模拟测试使用替身模拟图形、按键和存储等服务，无法验证真机稳定性或恢复能力。

## 来源和许可

保留上游 [LICENSE](../LICENSE) 和 [第三方说明](../THIRD_PARTY_NOTICES.md)。新增 Studio 文件采用 [Wonder Lantern Community License](../licenses/Wonder-Lantern.txt)。模拟器构建时从上游项目读取预设和示例图片，原始资源按各自许可使用。
