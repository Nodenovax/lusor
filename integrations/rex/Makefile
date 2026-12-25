APP := build/RexPhone.app
ARCH := $(shell uname -m)
ifeq ($(origin APPDIR),undefined)
  override INSTALL_APPDIR := $(if $(value HOME),$(value HOME)/Applications,)
else
  override INSTALL_APPDIR := $(value APPDIR)
endif
ifeq ($(origin PREFIX),undefined)
  override INSTALL_PREFIX := $(if $(value HOME),$(value HOME)/.local,)
else
  override INSTALL_PREFIX := $(value PREFIX)
endif
export APP
export INSTALL_APPDIR
export INSTALL_PREFIX

BRIDGE_FILES := bridge/phones.mjs bridge/stream.mjs bridge/device.mjs bridge/lusor.mjs bridge/server.mjs bridge/terminal-ui.mjs bridge/plugin.mjs bridge/viewer.html

.PHONY: build install uninstall install-native uninstall-native clean
build: $(APP)

$(APP): Sources/RexPhone.swift Info.plist RexPhone.icns bin/rexphone bin/rexphone-pane bin/rexphone-plugin lua/rexphone.lua $(BRIDGE_FILES) skills/rexphone/SKILL.md skills/rexphone/SKILL.ko.md README.md LICENSE
	mkdir -p $(APP)/Contents/MacOS $(APP)/Contents/Resources/bridge $(APP)/Contents/Resources/lua $(APP)/Contents/Resources/skills/rexphone
	swiftc -O -swift-version 5 -target $(ARCH)-apple-macos14 Sources/RexPhone.swift -o $(APP)/Contents/MacOS/RexPhone
	cp Info.plist $(APP)/Contents/Info.plist
	cp bin/rexphone bin/rexphone-pane bin/rexphone-plugin $(APP)/Contents/Resources/
	chmod +x $(APP)/Contents/Resources/rexphone $(APP)/Contents/Resources/rexphone-pane $(APP)/Contents/Resources/rexphone-plugin
	cp $(BRIDGE_FILES) $(APP)/Contents/Resources/bridge/
	cp lua/rexphone.lua $(APP)/Contents/Resources/lua/
	cp skills/rexphone/SKILL.md $(APP)/Contents/Resources/skills/rexphone/SKILL.md
	cp skills/rexphone/SKILL.ko.md $(APP)/Contents/Resources/skills/rexphone/SKILL.ko.md
	cp RexPhone.icns README.md LICENSE $(APP)/Contents/Resources/
	codesign --force --sign - $(APP)
	touch $(APP)

define STOP_MATCHING_APP
target_bin="$$abs_appdir/RexPhone.app/Contents/MacOS/RexPhone"; \
	real_bin="$$target_bin"; \
	if [ -d "$$abs_appdir" ]; then real_bin="$$(cd -P -- "$$abs_appdir" && pwd -P)/RexPhone.app/Contents/MacOS/RexPhone"; fi; \
	pids="$$(ps -x -U "$$(id -u)" -o pid=,comm= 2>/dev/null | TARGET_BIN="$$target_bin" REAL_BIN="$$real_bin" awk 'BEGIN { a = ENVIRON["TARGET_BIN"]; b = ENVIRON["REAL_BIN"]; } { p = $$1; sub(/^[[:space:]]*[0-9]+[[:space:]]+/, ""); if ($$0 == a || $$0 == b) print p; }' || true)"; \
	if [ -n "$$pids" ]; then kill $$pids 2>/dev/null || true; fi
endef

install: build
	@set -eu; \
	[ -n "$$INSTALL_APPDIR" ] || { echo "rexphone: APPDIR must not be empty" >&2; exit 1; }; \
	[ -n "$$INSTALL_PREFIX" ] || { echo "rexphone: PREFIX must not be empty" >&2; exit 1; }; \
	mkdir -p -- "$$INSTALL_APPDIR" "$$INSTALL_PREFIX/bin"; \
	case "$$INSTALL_APPDIR" in /*) abs_appdir="$$INSTALL_APPDIR" ;; *) abs_appdir="$$(cd -P -- "$$INSTALL_APPDIR" && pwd -P)" ;; esac; \
	case "$$INSTALL_PREFIX" in /*) abs_prefix="$$INSTALL_PREFIX" ;; *) abs_prefix="$$(cd -P -- "$$INSTALL_PREFIX" && pwd -P)" ;; esac; \
	$(STOP_MATCHING_APP); \
	rm -rf -- "$$abs_appdir/RexPhone.app"; \
	cp -R -- "$$APP" "$$abs_appdir/RexPhone.app"; \
	ln -sf -- "$$abs_appdir/RexPhone.app/Contents/Resources/rexphone" "$$abs_prefix/bin/rexphone"; \
	if [ -f "$$abs_appdir/RexPhone.app/Contents/Resources/rexphone-plugin" ]; then \
		ln -sf -- "$$abs_appdir/RexPhone.app/Contents/Resources/rexphone-plugin" "$$abs_prefix/bin/rexphone-plugin"; \
	fi; \
	printf 'installed %s and %s\n' "$$abs_appdir/RexPhone.app" "$$abs_prefix/bin/rexphone"

uninstall:
	@set -eu; \
	[ -n "$$INSTALL_APPDIR" ] || { echo "rexphone: APPDIR must not be empty" >&2; exit 1; }; \
	[ -n "$$INSTALL_PREFIX" ] || { echo "rexphone: PREFIX must not be empty" >&2; exit 1; }; \
	case "$$INSTALL_APPDIR" in /*) abs_appdir="$$INSTALL_APPDIR" ;; *) if [ -d "$$INSTALL_APPDIR" ]; then abs_appdir="$$(cd -P -- "$$INSTALL_APPDIR" && pwd -P)"; else abs_appdir="$$INSTALL_APPDIR"; fi ;; esac; \
	case "$$INSTALL_PREFIX" in /*) abs_prefix="$$INSTALL_PREFIX" ;; *) if [ -d "$$INSTALL_PREFIX" ]; then abs_prefix="$$(cd -P -- "$$INSTALL_PREFIX" && pwd -P)"; else abs_prefix="$$INSTALL_PREFIX"; fi ;; esac; \
	$(STOP_MATCHING_APP); \
	/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u "$$abs_appdir/RexPhone.app" 2>/dev/null || true; \
	rm -rf -- "$$abs_appdir/RexPhone.app" "$$abs_prefix/bin/rexphone" "$$abs_prefix/bin/rexphone-plugin"

install-native:
	@set -eu; \
	[ -n "$$INSTALL_PREFIX" ] || { echo "rexphone: PREFIX must not be empty" >&2; exit 1; }; \
	mkdir -p -- "$$INSTALL_PREFIX/bin" "$$INSTALL_PREFIX/share"; \
	case "$$INSTALL_PREFIX" in /*) abs_prefix="$$INSTALL_PREFIX" ;; *) abs_prefix="$$(cd -P -- "$$INSTALL_PREFIX" && pwd -P)" ;; esac; \
	share="$$abs_prefix/share/rexphone"; \
	if [ -L "$$share" ]; then \
		echo "rexphone: refusing to replace symlink $$share" >&2; exit 1; \
	elif [ -e "$$share" ] && [ ! -d "$$share" ]; then \
		echo "rexphone: refusing to replace non-directory $$share" >&2; exit 1; \
	elif [ -d "$$share" ]; then \
		is_empty=1; \
		for _entry in "$$share"/* "$$share"/.[!.]* "$$share"/..?*; do \
			if [ -e "$$_entry" ] || [ -L "$$_entry" ]; then is_empty=0; break; fi; \
		done; \
		if [ "$$is_empty" = 0 ]; then \
			marker="$$share/.rexphone-install"; \
			expected_marker="$$(printf 'rexphone-native-install-v1\nx')"; \
			if [ ! -f "$$marker" ] || [ -L "$$marker" ] || [ "$$(cat -- "$$marker" 2>/dev/null; printf x)" != "$$expected_marker" ]; then \
				echo "rexphone: refusing to replace unverified directory $$share" >&2; exit 1; \
			fi; \
		fi; \
		rm -rf -- "$$share"; \
	fi; \
	mkdir -p -- "$$share/bin" "$$share/bridge" "$$share/lua" "$$share/skills/rexphone"; \
	printf 'rexphone-native-install-v1\n' > "$$share/.rexphone-install"; \
	chmod 0644 "$$share/.rexphone-install"; \
	cp bin/rexphone bin/rexphone-pane bin/rexphone-plugin "$$share/bin/"; \
	chmod +x "$$share/bin/rexphone" "$$share/bin/rexphone-pane" "$$share/bin/rexphone-plugin"; \
	cp $(BRIDGE_FILES) "$$share/bridge/"; \
	cp lua/rexphone.lua "$$share/lua/"; \
	cp skills/rexphone/SKILL.md "$$share/skills/rexphone/SKILL.md"; \
	cp skills/rexphone/SKILL.ko.md "$$share/skills/rexphone/SKILL.ko.md"; \
	cp README.md LICENSE "$$share/"; \
	ln -sf -- "$$share/bin/rexphone" "$$abs_prefix/bin/rexphone"; \
	ln -sf -- "$$share/bin/rexphone-plugin" "$$abs_prefix/bin/rexphone-plugin"; \
	printf 'installed native RexPhone plugin into %s and %s\n' "$$share" "$$abs_prefix/bin"

uninstall-native:
	@set -eu; \
	[ -n "$$INSTALL_PREFIX" ] || { echo "rexphone: PREFIX must not be empty" >&2; exit 1; }; \
	case "$$INSTALL_PREFIX" in /*) abs_prefix="$$INSTALL_PREFIX" ;; *) if [ -d "$$INSTALL_PREFIX" ]; then abs_prefix="$$(cd -P -- "$$INSTALL_PREFIX" && pwd -P)"; else abs_prefix="$$INSTALL_PREFIX"; fi ;; esac; \
	share="$$abs_prefix/share/rexphone"; \
	if [ -L "$$share" ] || { [ -e "$$share" ] && [ ! -d "$$share" ]; }; then \
		echo "rexphone: refusing to remove unverified $$share" >&2; exit 1; \
	elif [ -d "$$share" ]; then \
		marker="$$share/.rexphone-install"; \
		expected_marker="$$(printf 'rexphone-native-install-v1\nx')"; \
		if [ ! -f "$$marker" ] || [ -L "$$marker" ] || [ "$$(cat -- "$$marker" 2>/dev/null; printf x)" != "$$expected_marker" ]; then \
			echo "rexphone: refusing to remove unverified directory $$share" >&2; exit 1; \
		fi; \
		rm -rf -- "$$share"; \
	fi; \
	rm -f -- "$$abs_prefix/bin/rexphone" "$$abs_prefix/bin/rexphone-plugin"

clean:
	rm -rf build
