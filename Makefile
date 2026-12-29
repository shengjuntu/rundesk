.PHONY: build host kun windows package package-host package-windows test test-kun check check-source clean

GO ?= go
EXE := $(shell $(GO) env GOEXE)
BUILD_FLAGS := -buildvcs=false -trimpath
PACKAGE_DIR ?= ../rundesk-portable
WINDOWS_PACKAGE_DIR ?= ../rundesk-windows-amd64
KUN_BINARY ?= bin/kun$(EXE)

build: host kun

host:
	CGO_ENABLED=0 $(GO) build $(BUILD_FLAGS) -o bin/rundesk$(EXE) ./cmd/rundesk

kun:
	CGO_ENABLED=0 $(GO) -C kun build $(BUILD_FLAGS) -o ../bin/kun$(EXE) ./cmd/kun

windows:
	CGO_ENABLED=0 GOOS=windows GOARCH=amd64 $(GO) build $(BUILD_FLAGS) -o bin/windows-amd64/rundesk.exe ./cmd/rundesk
	CGO_ENABLED=0 GOOS=windows GOARCH=amd64 $(GO) -C kun build $(BUILD_FLAGS) -o ../bin/windows-amd64/kun.exe ./cmd/kun

package: check-source build
	python3 -B scripts/package-release.py --binary "bin/rundesk$(EXE)" --kun "$(KUN_BINARY)" --output-dir "$(PACKAGE_DIR)"

package-host: check-source host
	python3 -B scripts/package-release.py --binary "bin/rundesk$(EXE)" --output-dir "$(PACKAGE_DIR)"

package-windows: check-source windows
	python3 -B scripts/package-release.py --binary bin/windows-amd64/rundesk.exe --kun bin/windows-amd64/kun.exe --output-dir "$(WINDOWS_PACKAGE_DIR)"

test-kun: build
	$(GO) -C kun/sdk test ./...
	$(GO) -C kun test ./...
	./bin/rundesk$(EXE) --check-kun
	RUNDESK_TEST_HOST="$(CURDIR)/bin/rundesk$(EXE)" RUNDESK_TEST_KUN="$(CURDIR)/bin/kun$(EXE)" $(GO) test -count=1 ./internal/app -run 'Test(KunDiagnosisFailedStepCitation|KunDiagnosticSourceRemainsPausedAndFrozen|SetupKun|BundledKun)'

test: build
	$(GO) -C kun/sdk test ./...
	$(GO) -C kun test ./...
	RUNDESK_TEST_HOST="$(CURDIR)/bin/rundesk$(EXE)" RUNDESK_TEST_KUN="$(CURDIR)/bin/kun$(EXE)" $(GO) test ./...

check-source:
	python3 -B scripts/check-source.py

check: check-source build
	RUNDESK_TEST_HOST="$(CURDIR)/bin/rundesk$(EXE)" RUNDESK_TEST_KUN="$(CURDIR)/bin/kun$(EXE)" $(GO) test -race ./...
	$(GO) vet ./...
	$(GO) -C kun test -race ./...
	$(GO) -C kun vet ./...
	$(GO) -C kun/sdk test -race ./...
	$(GO) -C kun/sdk vet ./...

clean:
	rm -f bin/rundesk bin/rundesk.exe bin/kun bin/kun.exe bin/rundesk-windows-amd64.exe bin/windows-amd64/rundesk.exe bin/windows-amd64/kun.exe
