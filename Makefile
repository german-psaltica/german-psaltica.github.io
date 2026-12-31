HUGO ?= hugo
PYTHON ?= python3
JOBS ?= 6
PORT ?= 1414
# Empty uses baseURL from hugo.toml. CI passes the Pages URL.
BASEURL ?=

.PHONY: all build generate serve clean

all: build

generate:
	$(PYTHON) scripts/build_library.py --jobs $(JOBS)

build: generate
	$(HUGO) --minify --cleanDestinationDir $(if $(BASEURL),--baseURL "$(BASEURL)")
	# Remove internal notation workflow artifacts from the generated site, never the source repository.
	rm -rf -- public/library/.github public/library/.gp-metadata public/library/.gp-audio
	@test ! -e public/library/.github && test ! -e public/library/.gp-metadata && test ! -e public/library/.gp-audio || (echo "Private notation workflow files must not be published." >&2; exit 1)

serve: generate
	$(HUGO) server --bind 127.0.0.1 --port $(PORT) --disableFastRender

clean:
	rm -rf public resources .hugo_build.lock
