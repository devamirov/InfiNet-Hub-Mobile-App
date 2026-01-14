#!/usr/bin/env python3
"""
Check ELF file alignment for 16KB page size support
Usage: python3 check-elf-alignment.py <path-to-so-file>
"""

import sys
import struct

def check_elf_alignment(filepath):
    """Check if ELF file has 16KB alignment"""
    try:
        with open(filepath, 'rb') as f:
            # Read ELF header
            magic = f.read(4)
            if magic != b'\x7fELF':
                print(f"❌ {filepath}: Not an ELF file")
                return False
            
            # Read EI_CLASS (32-bit or 64-bit)
            f.seek(4)
            ei_class = ord(f.read(1))
            
            # Read EI_DATA (endianness)
            ei_data = ord(f.read(1))
            
            # Determine struct format based on endianness
            if ei_data == 1:  # ELFDATA2LSB (little endian)
                endian = '<'
            else:  # ELFDATA2MSB (big endian)
                endian = '>'
            
            # Read program header table offset
            if ei_class == 1:  # 32-bit
                f.seek(28)
                phoff = struct.unpack(endian + 'I', f.read(4))[0]
                phentsize = struct.unpack(endian + 'H', f.read(2))[0]
                phnum = struct.unpack(endian + 'H', f.read(2))[0]
            else:  # 64-bit
                f.seek(32)
                phoff = struct.unpack(endian + 'Q', f.read(8))[0]
                phentsize = struct.unpack(endian + 'H', f.read(2))[0]
                phnum = struct.unpack(endian + 'H', f.read(2))[0]
            
            # Read program headers to find minimum alignment
            min_align = None
            max_align = 0
            
            for i in range(phnum):
                f.seek(phoff + i * phentsize)
                
                # Read p_type
                p_type = struct.unpack(endian + 'I', f.read(4))[0]
                
                if ei_class == 1:  # 32-bit
                    # Read p_offset (4), p_vaddr (4), p_paddr (4), p_filesz (4), p_memsz (4)
                    f.read(20)
                    # Read p_flags (4)
                    f.read(4)
                    # Read p_align
                    p_align = struct.unpack(endian + 'I', f.read(4))[0]
                else:  # 64-bit
                    # Read p_flags (4)
                    f.read(4)
                    # Read p_offset (8), p_vaddr (8), p_paddr (8), p_filesz (8), p_memsz (8)
                    f.read(40)
                    # Read p_align
                    p_align = struct.unpack(endian + 'Q', f.read(8))[0]
                
                # Only check LOAD segments (type 1)
                if p_type == 1 and p_align > 0:
                    if min_align is None or p_align < min_align:
                        min_align = p_align
                    if p_align > max_align:
                        max_align = p_align
            
            if min_align is None:
                print(f"⚠ {filepath}: Could not determine alignment")
                return None
            
            # Check if alignment is at least 16KB (16384 bytes)
            is_16kb_aligned = min_align >= 16384
            
            status = "✓" if is_16kb_aligned else "✗"
            print(f"{status} {filepath}")
            print(f"   Min alignment: {min_align} bytes ({min_align/1024:.1f} KB)")
            print(f"   Max alignment: {max_align} bytes ({max_align/1024:.1f} KB)")
            print(f"   16KB+ aligned: {'YES ✅' if is_16kb_aligned else 'NO ❌'}")
            
            return is_16kb_aligned
            
    except Exception as e:
        print(f"❌ Error checking {filepath}: {e}")
        return False

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: python3 check-elf-alignment.py <path-to-so-file>")
        sys.exit(1)
    
    filepath = sys.argv[1]
    result = check_elf_alignment(filepath)
    
    if result is True:
        sys.exit(0)
    elif result is False:
        sys.exit(1)
    else:
        sys.exit(2)

